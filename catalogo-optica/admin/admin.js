'use strict';
const $ = id => document.getElementById(id);
const endpoint = '/.netlify/functions/catalog';
let products = [], overrides = {}, revision = null, selected = null, dirty = false, busy = false, draft = null;
const defaults = { price: null, lensWidth: null, bridge: null, temple: null, availability: 'consultar' };
const availabilityLabels = { consultar: 'Consultar', disponible: 'Disponible', agotado: 'Agotado' };
function message(id, text, type = '') { $(id).textContent = text; $(id).className = type; }
async function api(action, body) {
  const response = await fetch(`${endpoint}?action=${action}`, { method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  let result;
  try { result = await response.json(); } catch { throw new Error('No se pudo conectar con el panel. Vuelve a intentarlo.'); }
  if (!response.ok) {
    if (response.status === 401 && action !== 'login') lock();
    throw new Error(result.error || 'No se pudieron guardar los cambios.');
  }
  return result;
}
function lock() {
  if (dirty && selected && !$('workspace').hidden) draft = { id: selected.id, values: Object.fromEntries(Object.keys(defaults).map(key => [key, $(key).value])) };
  $('workspace').hidden = true; $('logout').hidden = true; $('login-panel').hidden = false; $('password').value = '';
}
function fieldsFor(id) { return { ...defaults, ...overrides[id] }; }
function normalize(text) { return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
function renderList() {
  const query = normalize($('search').value);
  const list = products.filter(p => normalize(`${p.id} ${p.name} ${p.brand}`).includes(query));
  $('product-list').replaceChildren();
  $('count').textContent = `${list.length} armazones`;
  for (const product of list) {
    const button = document.createElement('button'); button.type = 'button'; button.setAttribute('aria-current', String(selected?.id === product.id));
    const fields = fieldsFor(product.id);
    for (const [text, cls] of [[product.id,'code'],[product.name,'name'],[fields.price === null ? 'Precio por confirmar' : new Intl.NumberFormat('es-EC',{style:'currency',currency:'USD'}).format(fields.price), 'status']]) {
      const span = document.createElement('span'); span.textContent = text; span.className = cls; button.append(span);
    }
    button.addEventListener('click', () => choose(product)); $('product-list').append(button);
  }
  if (!list.length) $('product-list').textContent = 'No se encontraron armazones con esa búsqueda.';
}
function choose(product, force = false) {
  if (busy || (!force && dirty && !window.confirm('Tienes cambios sin guardar. ¿Quieres descartarlos y abrir otra ficha?'))) return;
  selected = product; dirty = false;
  $('product-code').textContent = product.id;
  $('product-name').textContent = product.name;
  $('product-brand').textContent = product.brand;
  $('product-photo').src = '../' + product.image;
  $('product-photo').alt = product.name;
  $('public-link').href = '../?producto=' + encodeURIComponent(product.id);
  const fields = fieldsFor(product.id);
  for (const key of Object.keys(defaults)) $(key).value = fields[key] ?? '';
  $('updated').textContent = fields.updatedAt ? 'Última actualización: ' + new Date(fields.updatedAt).toLocaleString('es-EC') : 'Esta ficha todavía no tiene cambios guardados.';
  message('save-message', ''); renderList();
}
async function unlock() {
  const [seed, state] = await Promise.all([fetch('../products.json', { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error('No se pudo cargar la colección.'); return r.json(); }), api('list')]);
  products = seed; overrides = state.items; revision = state.revision;
  $('login-panel').hidden = true; $('workspace').hidden = false; $('logout').hidden = false; $('password').value = '';
  message('global-message', ''); choose(products.find(p => p.id === (draft?.id || selected?.id)) || products[0], true);
  if (draft?.id === selected.id) {
    for (const [key, value] of Object.entries(draft.values)) $(key).value = value;
    dirty = true; message('save-message', 'Recuperamos tus cambios sin guardar. Revísalos y pulsa Guardar y publicar.'); draft = null;
  }
}
$('login-form').addEventListener('submit', async event => {
  event.preventDefault(); $('login-button').disabled = true; message('login-message', 'Entrando…');
  try { await api('login', { password: $('password').value }); await unlock(); }
  catch (error) { message('login-message', error.message, 'error'); }
  finally { $('password').value = ''; $('login-button').disabled = false; }
});
$('edit-form').addEventListener('input', () => { dirty = true; message('save-message', 'Cambios sin guardar'); });
$('edit-form').addEventListener('submit', async event => {
  event.preventDefault(); if (!selected || busy) return;
  const fields = {};
  for (const key of ['price','lensWidth','bridge','temple']) fields[key] = $(key).value === '' ? null : Number($(key).value);
  fields.availability = $('availability').value;
  busy = true; $('save').disabled = true; message('save-message', 'Guardando en la web…');
  for (const control of $('edit-form').querySelectorAll('input, select')) control.disabled = true;
  try {
    const result = await api('save', { id: selected.id, fields, revision });
    overrides = result.items; revision = result.revision; dirty = false;
    busy = false; choose(selected, true); message('save-message', 'Guardado. La ficha pública ya está actualizada.', 'success');
  } catch (error) { message('save-message', error.message, 'error'); }
  finally { busy = false; $('save').disabled = false; for (const control of $('edit-form').querySelectorAll('input, select')) control.disabled = false; }
});
$('search').addEventListener('input', renderList);
$('logout').addEventListener('click', async () => {
  if (busy || (dirty && !window.confirm('Tienes cambios sin guardar. ¿Quieres salir de todas formas?'))) return;
  try { await api('logout', {}); dirty = false; lock(); message('login-message', 'Sesión cerrada.'); }
  catch (error) { message('global-message', error.message, 'error'); }
});
$('download').addEventListener('click', () => {
  const data = JSON.stringify({ exportedAt: new Date().toISOString(), products: products.map(product => ({ ...product, ...fieldsFor(product.id) })) }, null, 2);
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = 'vitalife-catalogo-' + new Date().toISOString().slice(0,10) + '.json'; a.click(); URL.revokeObjectURL(url);
});
window.addEventListener('beforeunload', event => { if (dirty || busy) { event.preventDefault(); event.returnValue = ''; } });
(async () => {
  try { const session = await api('session'); if (session.authenticated) await unlock(); else message('login-message', ''); }
  catch (error) { message('login-message', error.message, 'error'); $('activate').hidden = !error.message.includes('activar tu contraseña'); }
})();
