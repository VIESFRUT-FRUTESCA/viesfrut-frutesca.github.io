// App del celular "Eliminados y cambios en Fenix": quién elimina o modifica documentos, en Viesfrut y Frutesca.
// Solo lectura: lee Supabase (lo sube el sincronizador de la oficina). No toca Fenix.
const CFG = window.MOVIL || {};
const DOMINIO = '@fincas.viesfrut.net';                     // el usuario se escribe sin correo; Supabase lo necesita con esta forma
const correo = u => (u = u.trim().toLowerCase(), u.includes('@') ? u : u.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, '.') + DOMINIO);
const usuarioApp = e => String(e || '').replace(DOMINIO, '').replace(/\./g, ' ').toUpperCase();
const EMPRESAS = [['AMBAS', 'Ambas'], ['VIESFRUT', 'Viesfrut'], ['FRUTESCA', 'Frutesca']];
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const ACC = { eliminar: ['🗑️', 'Eliminó'], modificar: ['✏️', 'Modificó'], crear: ['➕', 'Creó'] };
const FUENTE = { bit: 'Bitácora de Fenix', aud: 'Auditoría de Fenix', esp: 'Detectado por el sincronizador' };
const ACCIONES = { eliminar: ['eliminar'], modificar: ['modificar'], todo: ['eliminar', 'modificar', 'crear'] };

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n2 = v => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const n0 = v => Number(v || 0).toLocaleString('en-US', { maximumFractionDigits: 0 });
const iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const fch = v => v ? String(v).slice(0, 10).split('-').reverse().join('/') : '';
const cuando = v => new Date(v).toLocaleString('es-EC', { timeZone: 'America/Guayaquil', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
const nomEmp = e => (EMPRESAS.find(x => x[0] === e) || [, e])[1];

// ---------- calendario bananero: semanas lunes a domingo ----------
function semanaBananera(fecha) {
  const [y, m, d] = fecha.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  const anio = t.getUTCFullYear();
  return { anio, sem: Math.ceil(((t - Date.UTC(anio, 0, 1)) / 864e5 + 1) / 7) };
}
function lunesSemana1(anio) { const t = new Date(Date.UTC(anio, 0, 4)); t.setUTCDate(t.getUTCDate() + 1 - (t.getUTCDay() || 7)); return t; }
const semanasDe = a => semanaBananera(`${a}-12-28`).sem;

// ---------- sesión (Supabase) ----------
let sesion = JSON.parse(localStorage.elimSesion || 'null');
async function auth(tipo, cuerpo) {
  const r = await fetch(`${CFG.url}/auth/v1/token?grant_type=${tipo}`, { method: 'POST', headers: { apikey: CFG.clave_publica, 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(r.status === 400 ? 'Usuario o contraseña incorrectos' : (j.error_description || j.msg || 'No se pudo entrar'));
  sesion = { token: j.access_token, refresco: j.refresh_token, vence: Date.now() + (j.expires_in - 60) * 1000, email: j.user?.email };
  localStorage.elimSesion = JSON.stringify(sesion);
}
async function token() {
  if (sesion && Date.now() > sesion.vence) {
    try { await auth('refresh_token', { refresh_token: sesion.refresco }); } catch { salir(); throw new Error('La sesión venció'); }
  }
  return sesion?.token;
}
function salir() { sesion = null; localStorage.removeItem('elimSesion'); pantallaLogin(); }
async function nube(ruta, cuerpo, rango) {
  let r;
  try {
    r = await fetch(`${CFG.url}/rest/v1/${ruta}`, { method: cuerpo ? 'POST' : 'GET', headers: { apikey: CFG.clave_publica, Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json', ...(rango ? { Range: rango } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  } catch { throw new Error('Sin conexión a internet'); }
  if (r.status === 401) { salir(); throw new Error('Vuelve a entrar'); }
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.message || 'No se pudo leer (' + r.status + ')'); }
  return r.json();
}

// ---------- estado ----------
const hoy = iso(new Date()), sh = semanaBananera(hoy);
const f = { emp: localStorage.elimEmp || 'AMBAS', accion: 'eliminar', modo: 'semana', anio: sh.anio, sem: sh.sem, mes: hoy.slice(0, 7), dia: hoy,
            usuario: '', buscar: '', limite: 300 };
let esAdmin = false, pedido = 0, pedidoU = 0, avisoInstalar = null, eventos = [];
const emps = () => f.emp === 'AMBAS' ? ['VIESFRUT', 'FRUTESCA'] : [f.emp];

function rango() {
  if (f.modo === 'semana') {
    const l = lunesSemana1(f.anio); l.setUTCDate(l.getUTCDate() + 7 * (f.sem - 1));
    const d = l.toISOString().slice(0, 10); l.setUTCDate(l.getUTCDate() + 6);
    return [d, l.toISOString().slice(0, 10)];
  }
  if (f.modo === 'mes') { const [a, m] = f.mes.split('-').map(Number); return [`${f.mes}-01`, new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10)]; }
  if (f.modo === 'anio') return [`${f.anio}-01-01`, `${f.anio}-12-31`];
  return [f.dia, f.dia];
}

// ---------- instalar ----------
const UA = navigator.userAgent;
const esIOS = /iPhone|iPad|iPod/i.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const enApp = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const navInterno = /FBAN|FBAV|FB_IAB|Instagram|Line\/|WhatsApp|MicroMessenger|TikTok|Snapchat|; wv\)/i.test(UA);
function hoja(html) {
  const h = document.createElement('div'); h.className = 'hoja';
  h.innerHTML = `<div><div class="asa"></div>${html}</div>`;
  document.body.append(h);
  h.addEventListener('click', ev => { if (ev.target === h) h.remove(); });
  return h;
}
async function instalar() {
  if (avisoInstalar) { avisoInstalar.prompt(); await avisoInstalar.userChoice; avisoInstalar = null; return; }
  const link = location.origin + location.pathname;
  let cuerpo;
  if (enApp()) cuerpo = '<p>✅ Ya estás usando la app instalada.</p>';
  else if (navInterno) cuerpo = `<div class="caja-aviso">Abriste el link dentro de otra aplicación (por ejemplo WhatsApp). Desde ahí no se puede instalar.</div>
      <ol class="pasos"><li>Toca <b>Copiar link</b>.</li><li>Ábrelo en <b>${esIOS ? 'Safari' : 'Chrome'}</b>.</li><li>Vuelve a tocar <b>Instalar</b>.</li></ol><button class="btn copiar">Copiar link</button>`;
  else if (esIOS) cuerpo = `<ol class="pasos"><li>En <b>Safari</b>, toca <b>Compartir</b> <span class="ico">⬆︎</span>.</li><li>Toca <b>Agregar a inicio</b> <span class="ico">＋</span>.</li><li>Toca <b>Agregar</b>. Aparece el ícono <b>Eliminados</b>.</li></ol>`;
  else cuerpo = `<ol class="pasos"><li>Toca el menú <span class="ico">⋮</span> del navegador.</li><li>Toca <b>Instalar aplicación</b> (o <b>Agregar a la pantalla principal</b>).</li><li>Confirma. Aparece el ícono <b>Eliminados</b>.</li></ol>`;
  const h = hoja(`<h3>📲 Instalar en el celular</h3>${cuerpo}<div style="height:10px"></div><button class="btn2 cerrar" style="width:100%">Cerrar</button>`);
  h.querySelector('.cerrar').onclick = () => h.remove();
  h.querySelector('.copiar')?.addEventListener('click', async ev => { try { await navigator.clipboard.writeText(link); ev.target.textContent = '✓ Link copiado'; } catch { prompt('Copia este link:', link); } });
}

// ---------- login ----------
function pantallaLogin(msg = '') {
  $('#app').innerHTML = `<div class="login"><div class="caja"><img src="icono-192.png" alt="">
      <h2>Eliminados y cambios</h2><div class="sub">Quién elimina o modifica en Fenix · Viesfrut · Frutesca</div>
      <form><input type="text" name="u" placeholder="Usuario" autocomplete="username" autocapitalize="characters" spellcheck="false" required>
      <input type="password" name="c" placeholder="Contraseña" autocomplete="current-password" required>
      <button type="submit" class="btn">Entrar</button><div class="error">${esc(msg)}</div></form>
      ${enApp() ? '' : '<div class="ayuda"><button class="lnk instalar">📲 Instalar en el celular</button></div>'}</div>
      <div class="pie2">Solo lectura · no cambia nada en Fenix</div></div>`;
  $('.instalar')?.addEventListener('click', instalar);
  $('form').onsubmit = async ev => {
    ev.preventDefault();
    const b = ev.target.querySelector('button'); b.disabled = true; b.textContent = 'Entrando…';
    try { await auth('password', { email: correo(ev.target.u.value), password: ev.target.c.value }); iniciar(); }
    catch (e) { pantallaLogin(e.message); }
  };
}

// ---------- pantalla principal ----------
async function iniciar() {
  if (!sesion) return pantallaLogin();
  try { if (!(await nube('rpc/el_autorizado', {}))) { const e = sesion.email; salir(); return pantallaLogin(`El usuario ${usuarioApp(e)} no tiene permiso para esta app. Pide que lo agreguen.`); } }
  catch (e) { return pantallaLogin(e.message); }
  esAdmin = await nube('rpc/el_soy_admin', {}).catch(() => false);
  $('#app').innerHTML = `<header class="barra"><img src="icono-192.png" alt="">
      <div class="tt"><h1>Eliminados</h1><span class="act">Conectando…</span></div>
      <select class="emp" aria-label="Empresa">${EMPRESAS.map(([k, t]) => `<option value="${k}" ${k === f.emp ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <button class="ibtn menu-btn" aria-label="Menú">☰</button></header>
    <main id="main"></main>`;
  $('.emp').onchange = ev => { f.emp = localStorage.elimEmp = ev.target.value; f.usuario = ''; cargar(); };
  $('.menu-btn').onclick = menu;
  cargar();
}

function menu() {
  const h = hoja(`<h3>${esc(usuarioApp(sesion.email))}</h3><div class="menu">
      <button data-m="act"><i>⟳</i>Actualizar</button>
      ${enApp() ? '' : '<button data-m="inst"><i>📲</i>Instalar en el celular</button>'}
      ${esAdmin ? '<button data-m="usr"><i>👤</i>Usuarios de esta app</button>' : ''}
      <button data-m="salir"><i>⎋</i>Salir</button></div>`);
  h.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { h.remove(); ({ act: cargar, inst: instalar, usr: pantallaUsuarios, salir })[b.dataset.m](); });
}

function mover(paso) {
  if (f.modo === 'semana') {
    f.sem += paso;
    if (f.sem < 1) { f.anio--; f.sem = semanasDe(f.anio); } else if (f.sem > semanasDe(f.anio)) { f.anio++; f.sem = 1; }
  } else if (f.modo === 'mes') { const [a, m] = f.mes.split('-').map(Number); f.mes = new Date(Date.UTC(a, m - 1 + paso, 1)).toISOString().slice(0, 7); }
  else if (f.modo === 'anio') f.anio += paso;
  else { const d = new Date(f.dia + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + paso); f.dia = d.toISOString().slice(0, 10); }
  cargar();
}

function marco() {
  const [desde, hasta] = rango();
  const selector = f.modo === 'semana'
    ? `<div class="sel"><select class="sem" aria-label="Semana">${Array.from({ length: semanasDe(f.anio) }, (_, i) => i + 1).map(n => `<option value="${n}" ${n === f.sem ? 'selected' : ''}>Semana ${n}</option>`).join('')}</select>
       <select class="anio" aria-label="Año">${[sh.anio - 2, sh.anio - 1, sh.anio, sh.anio + 1].map(a => `<option ${a === f.anio ? 'selected' : ''}>${a}</option>`).join('')}</select></div>`
    : f.modo === 'mes' ? `<input type="month" class="mes" value="${f.mes}" aria-label="Mes">`
    : f.modo === 'anio' ? `<div class="sel"><select class="anio" aria-label="Año">${Array.from({ length: 6 }, (_, i) => sh.anio - 5 + i).map(a => `<option ${a === f.anio ? 'selected' : ''}>${a}</option>`).join('')}</select></div>`
    : `<input type="date" class="dia" value="${f.dia}" aria-label="Día">`;
  $('#main').innerHTML = `
    <div class="arriba"><div class="izq">
      <section class="card">
        <div class="seg">${[['eliminar', '🗑️ Eliminados'], ['modificar', '✏️ Modificados'], ['todo', 'Todo']].map(([k, t]) => `<button data-acc="${k}" class="${f.accion === k ? 'on' : ''}">${t}</button>`).join('')}</div>
        <div class="seg" style="margin-top:10px">${[['dia', 'Día'], ['semana', 'Semana'], ['mes', 'Mes'], ['anio', 'Año']].map(([k, t]) => `<button data-modo="${k}" class="${f.modo === k ? 'on' : ''}">${t}</button>`).join('')}</div>
        <div class="paso"><button class="flecha" data-paso="-1" aria-label="Anterior">‹</button>
          <div class="centro">${selector}<div class="rango">${fch(desde)}${hasta !== desde ? ' al ' + fch(hasta) : ''}</div></div>
          <button class="flecha" data-paso="1" aria-label="Siguiente">›</button></div>
      </section>
      <section class="kpis"><div class="kpi eli"><span>Eliminados</span><b class="k-eli">…</b></div><div class="kpi mod"><span>Modificados</span><b class="k-mod">…</b></div>
        <div class="kpi ancho"><span>Usuarios</span><b class="k-usr">…</b></div></section>
    </div>
    <section class="card"><div class="ptit"><h2>Por usuario de Fenix</h2>${f.usuario ? '<button class="lnk quitar-u">Ver todos</button>' : ''}</div>
      <div class="usrs"><div class="cargando">Consultando…</div></div>
      <div class="nota">Toca un usuario para ver solo lo suyo.</div></section></div>
    <section class="card">
      <div class="kxtit"><h2>${f.accion === 'eliminar' ? 'Documentos eliminados' : f.accion === 'modificar' ? 'Documentos modificados' : 'Todos los registros'}</h2><span class="cuenta"></span></div>
      <div class="rango">${esc(nomEmp(f.emp))}${f.usuario ? ' · ' + esc(f.usuario) : ''}</div>
      <div class="kxbar"><input type="search" class="buscar" placeholder="Buscar documento, módulo, proveedor…" value="${esc(f.buscar)}"></div>
      <div class="lista"><div class="cargando">Consultando…</div></div>
      <div class="nota">Fuentes: la bitácora y la auditoría que guarda Fenix (con el usuario que lo hizo) y lo que el sincronizador ve desaparecer o cambiar en Fenix (desde el 17/12/2026).</div>
    </section>`;
  document.querySelectorAll('[data-acc]').forEach(b => b.onclick = () => { f.accion = b.dataset.acc; f.usuario = ''; cargar(); });
  document.querySelectorAll('[data-modo]').forEach(b => b.onclick = () => { f.modo = b.dataset.modo; cargar(); });
  document.querySelectorAll('[data-paso]').forEach(b => b.onclick = () => mover(+b.dataset.paso));
  $('.sem')?.addEventListener('change', ev => { f.sem = +ev.target.value; cargar(); });
  $('.anio')?.addEventListener('change', ev => { f.anio = +ev.target.value; if (f.modo === 'semana') f.sem = Math.min(f.sem, semanasDe(f.anio)); cargar(); });
  $('.mes')?.addEventListener('change', ev => { if (ev.target.value) { f.mes = ev.target.value; cargar(); } });
  $('.dia')?.addEventListener('change', ev => { if (ev.target.value) { f.dia = ev.target.value; cargar(); } });
  $('.quitar-u')?.addEventListener('click', () => { f.usuario = ''; cargar(); });
  let t; $('.buscar').oninput = ev => { clearTimeout(t); t = setTimeout(() => { f.buscar = ev.target.value.trim(); cargarLista(); }, 400); };
}

async function cargar() {
  marco();
  const [desde, hasta] = rango();
  f.limite = 300;
  nube('rpc/el_actualizado', { p_emp: 'VIESFRUT' }).then(a => { const e = $('.act'); if (e && a) e.textContent = 'Fenix al ' + cuando(a); }).catch(() => {});
  const yo = ++pedidoU;
  try {
    const [porAcc, porUsr] = await Promise.all([
      Promise.all(['eliminar', 'modificar'].flatMap(a => emps().map(e => nube('rpc/el_por_usuario', { p_emp: e, p_desde: desde, p_hasta: hasta, p_acciones: [a] }).then(r => [a, r])))),
      Promise.all(emps().map(e => nube('rpc/el_por_usuario', { p_emp: e, p_desde: desde, p_hasta: hasta, p_acciones: ACCIONES[f.accion] }))),
    ]);
    if (yo !== pedidoU) return;
    const tot = { eliminar: 0, modificar: 0 };
    porAcc.forEach(([a, r]) => r.forEach(x => tot[a] += +x.n));
    const m = new Map();
    porUsr.flat().forEach(x => m.set(x.usuario, (m.get(x.usuario) || 0) + +x.n));
    const us = [...m.entries()].sort((a, b) => b[1] - a[1]), max = us[0]?.[1] || 1;
    $('.k-eli').textContent = n0(tot.eliminar); $('.k-mod').textContent = n0(tot.modificar); $('.k-usr').textContent = n0(us.length);
    $('.usrs').innerHTML = us.length ? us.map(([u, n]) => `<button class="u ${u === f.usuario ? 'on' : ''}" data-u="${esc(u)}"><span>${esc(u)}</span><i><em style="width:${(100 * n / max).toFixed(1)}%"></em></i><b>${n0(n)}</b></button>`).join('')
      : '<div class="cargando">Nadie en este periodo.</div>';
    document.querySelectorAll('[data-u]').forEach(b => b.onclick = () => { f.usuario = f.usuario === b.dataset.u ? '' : b.dataset.u; cargar(); });
  } catch (e) {
    if (yo === pedidoU) $('.usrs').innerHTML = `<div class="cargando error">${esc(e.message)}<br><br><button class="lnk reint">Reintentar</button></div>`;
    $('.reint')?.addEventListener('click', cargar);
  }
  cargarLista();
}

async function cargarLista() {
  const yo = ++pedido, caja = $('.lista'), [desde, hasta] = rango();
  caja.innerHTML = '<div class="cargando">Consultando…</div>';
  let total = 0;
  try {
    const partes = await Promise.all(emps().map(async e => {
      const r = await nube('rpc/el_lista', { p_emp: e, p_desde: desde, p_hasta: hasta, p_acciones: ACCIONES[f.accion], p_usuario: f.usuario || null, p_buscar: f.buscar || null, p_limite: f.limite }, `0-${f.limite - 1}`);
      total += +(r[0]?.total || 0);
      return r.map(x => ({ ...x, emp: e }));
    }));
    if (yo !== pedido) return;
    eventos = partes.flat().sort((a, b) => b.cuando.localeCompare(a.cuando)).slice(0, f.limite);
  } catch (e) { if (yo === pedido) caja.innerHTML = `<div class="cargando error">${esc(e.message)}</div>`; return; }
  $('.cuenta').textContent = `${n0(eventos.length)} de ${n0(total)}`;
  if (!eventos.length) { caja.innerHTML = '<div class="cargando">No hay registros en este periodo.</div>'; return; }
  caja.innerHTML = eventos.map((x, i) => tarjeta(x, i)).join('') +
    (total > eventos.length && f.limite < 5000 ? `<div class="mas">Se muestran los ${n0(eventos.length)} más recientes de ${n0(total)}. <button class="cargar-mas">Ver hasta 5,000</button></div>` : '');
  caja.querySelector('.cargar-mas')?.addEventListener('click', () => { f.limite = 5000; cargarLista(); });
  caja.querySelectorAll('[data-ver]').forEach(b => b.onclick = () => {
    const d = b.closest('.ev').querySelector('.det');
    if (d) { d.remove(); b.textContent = 'Ver detalle'; return; }
    b.closest('.ev').insertAdjacentHTML('beforeend', detalle(eventos[+b.dataset.ver])); b.textContent = 'Ocultar detalle';
  });
}

function tarjeta(x, i) {
  const [ic, verbo] = ACC[x.accion] || ['•', x.accion], d = x.detalle || {};
  const quien = x.usuario ? `<b>${esc(x.usuario)}</b>` : d.creado_por ? `<span style="color:var(--tenue)">Fenix no anotó quién · lo había registrado</span> <b>${esc(d.creado_por)}</b>` : '<span style="color:var(--tenue)">Fenix no anotó el usuario</span>';
  const extra = [d.concepto, d.tercero && 'Prov./cliente ' + d.tercero, d.valor != null && d.valor !== '' && '$' + n2(d.valor), d.fecha_doc && 'del ' + fch(d.fecha_doc)].filter(Boolean).join(' · ');
  const hayDet = x.fuente === 'esp' || Object.keys(d).length;
  return `<article class="ev"><div class="l1"><div class="ic ${esc(x.accion)}">${ic}</div><div class="tx">
      <div class="t1"><b>${esc(x.modulo || '')} ${esc(x.documento || '')}</b><time>${cuando(x.cuando)}</time></div>
      <div class="quien">${verbo}: ${quien}</div>
      ${extra ? `<div class="t3">${esc(extra)}</div>` : ''}
      <div class="t3">${f.emp === 'AMBAS' ? `<span class="tag">${esc(nomEmp(x.emp))}</span> ` : ''}${esc(FUENTE[x.fuente] || x.fuente)}${x.equipo ? ' · equipo ' + esc(x.equipo) : ''}</div>
      ${hayDet ? `<div class="mas"><button data-ver="${i}">Ver detalle</button></div>` : ''}</div></div></article>`;
}

const CAMPO = { debasi: 'Débito', creasi: 'Crédito', fecasi: 'Fecha del asiento', desasi: 'Descripción', cantidad: 'Cantidad', costo_u: 'Costo unitario',
  codart: 'Artículo', codalmacen: 'Bodega', total: 'Total', subtotal: 'Subtotal', importe: 'Importe', concepto: 'Concepto', comen1: 'Comentario',
  comen2: 'Comentario 2', comen3: 'Comentario 3', provee: 'Proveedor', codprov: 'Proveedor', codcli: 'Cliente', cliente: 'Cliente', emision: 'Emisión',
  vence: 'Vence', user_id: 'Usuario', numdoc: 'N° documento', tipinv: 'Tipo', cod_orden: 'Centro de costo', fecha_mov: 'Fecha del movimiento',
  prov_cli: 'Proveedor / cliente', tot_req: 'Total', tot_pagar: 'Total a pagar', iva: 'IVA', formapag: 'Forma de pago', refer: 'Referencia',
  referencia: 'Referencia', tipdoc: 'Tipo de documento', numcom: 'N° comprobante', numfac: 'N° factura', codasi: 'Asiento' };
const nomCampo = k => CAMPO[k] || k;
const valor = v => v == null || v === '' ? '—' : typeof v === 'number' ? n2(v) : String(v).match(/^\d{4}-\d\d-\d\d/) ? fch(v) + String(v).slice(10, 16).replace('T', ' ') : String(v);
function detalle(x) {
  const d = x.detalle || {}, fila = (k, v) => v == null || v === '' ? '' : `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`;
  let h = '<div class="det"><table>' + fila('Empresa', nomEmp(x.emp)) + fila('Documento', x.documento) + fila('Módulo', x.modulo)
    + fila('Fecha del documento', d.fecha_doc && fch(d.fecha_doc)) + fila('Lo registró', d.creado_por) + fila('Usuario en el documento', d.usuario_doc)
    + fila('Concepto', d.concepto) + fila('Proveedor / cliente', d.tercero) + fila('Bodega', d.bodega) + fila('Tipo', d.tipo)
    + fila('Valor', d.valor != null && d.valor !== '' ? '$' + n2(d.valor) : '') + fila('Serie', d.serie) + fila('Secuencia', d.secuencia) + fila('Observación', d.audobs) + '</table>';
  if (d.cambios?.length) {
    h += `<div style="margin-top:8px;font-weight:700">Qué cambió</div><table>`;
    d.cambios.forEach(l => l.cambios.forEach(c => { h += `<tr><td>${l.codart ? esc(l.codart) + ' · ' : ''}${esc(nomCampo(c.campo))}</td><td><span class="antes">${esc(valor(c.antes))}</span> → <span class="despues">${esc(valor(c.despues))}</span></td></tr>`; }));
    h += '</table>';
  }
  if (d.lineas?.length) {
    h += `<div style="margin-top:8px;font-weight:700">Líneas que tenía (${n0(d.n_lineas || d.lineas.length)})</div><table>`;
    d.lineas.forEach(l => { h += `<tr><td>${esc(l.codart)}</td><td>${n2(l.cantidad)} × $${Number(l.costo_u || 0).toLocaleString('en-US', { maximumFractionDigits: 4 })} · ${esc(l.bodega || '')}</td></tr>`; });
    h += '</table>';
  }
  if (d.datos) {
    h += `<details style="margin-top:8px"><summary>Todos los datos que tenía</summary><table>${Object.entries(d.datos).map(([k, v]) => fila(nomCampo(k), valor(v))).join('')}</table></details>`;
  }
  return h + '</div>';
}

// ---------- usuarios de esta app (solo super usuario) ----------
async function pantallaUsuarios() {
  const h = hoja(`<h3>👤 Usuarios de esta app</h3>
    <div class="nota" style="margin:-4px 0 10px">Esta lista es aparte de la app de fincas. Si el usuario ya existe en la otra app, se le da permiso aquí y la contraseña nueva vale para las dos.</div>
    <form class="nuevo" style="display:flex;flex-direction:column;gap:10px;padding-bottom:14px;border-bottom:1px solid #eef1f5">
      <b style="font-size:14px">Dar acceso o cambiar contraseña</b>
      <input name="u" type="text" placeholder="Usuario (ej. JUAN PEREZ)" autocomplete="off" autocapitalize="characters" required>
      <input name="c" type="password" placeholder="Contraseña (mínimo 6)" autocomplete="new-password" minlength="6" required>
      <label class="sw"><input type="checkbox" name="a">Super usuario (puede dar acceso a otros)</label>
      <button type="submit" class="btn">Guardar usuario</button><div class="msg"></div></form>
    <div class="lista-u"><div class="cargando">Cargando…</div></div>
    <button class="btn2 cerrar" style="width:100%;margin-top:10px">Cerrar</button>`);
  h.querySelector('.cerrar').onclick = () => h.remove();
  const lista = async () => {
    try {
      const us = await nube('rpc/el_usuarios', {});
      h.querySelector('.lista-u').innerHTML = us.map(u => `<label class="op">${esc(usuarioApp(u.email))}${u.admin ? ' ⭐' : ''}
        ${u.email === sesion.email ? '<small>(tú)</small>' : `<small><button class="lnk" data-q="${esc(u.email)}" style="color:var(--rojo)">Quitar</button></small>`}</label>`).join('');
      h.querySelectorAll('[data-q]').forEach(b => b.onclick = async ev => {
        ev.preventDefault();
        if (!confirm(`¿Quitar a ${usuarioApp(b.dataset.q)} de esta app?`)) return;
        try { await nube('rpc/el_quitar_usuario', { p_email: b.dataset.q }); lista(); } catch (e) { alert(e.message); }
      });
    } catch (e) { h.querySelector('.lista-u').innerHTML = `<div class="error">${esc(e.message)}</div>`; }
  };
  h.querySelector('.nuevo').onsubmit = async ev => {
    ev.preventDefault();
    const fo = ev.target, msg = fo.querySelector('.msg'), u = fo.u.value.trim().normalize('NFD').replace(/[̀-ͯ]/g, '');
    try {
      await nube('rpc/el_crear_usuario', { p_usuario: u, p_clave: fo.c.value, p_admin: fo.a.checked });
      msg.innerHTML = `<span class="pos">Listo: ${esc(u.toUpperCase())} ya puede entrar.</span>`; fo.reset(); lista();
    } catch (e) { msg.innerHTML = `<span class="error">${esc(e.message)}</span>`; }
  };
  lista();
}

// ---------- arranque ----------
window.addEventListener('beforeinstallprompt', ev => { ev.preventDefault(); avisoInstalar = ev; });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
iniciar();
