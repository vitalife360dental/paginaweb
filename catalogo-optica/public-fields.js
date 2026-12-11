/* Los precios y medidas guardados en el panel sustituyen solo los datos editables. */
'use strict';
function catalogPrice(product) {
  return typeof product.price === 'number' && Number.isFinite(product.price)
    ? new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' }).format(product.price)
    : 'Por confirmar';
}
function catalogMeasure(product, key) {
  return typeof product[key] === 'number' && Number.isFinite(product[key]) ? `${product[key]} mm` : 'Por confirmar';
}
function catalogAvailability(product) {
  return ({ disponible: 'Disponible', agotado: 'Agotado', consultar: 'Consultar' })[product.availability] || 'Consultar';
}
async function refreshCatalogFields() {
  try {
    const response = await fetch('/.netlify/functions/catalog?action=public', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error('catalog-unavailable');
    const data = await response.json();
    for (const product of products) {
      const saved = data.items?.[product.id]; if (!saved) continue;
      for (const key of ['price','lensWidth','bridge','temple']) product[key] = typeof saved[key] === 'number' && Number.isFinite(saved[key]) ? saved[key] : null;
      product.availability = ['disponible','agotado','consultar'].includes(saved.availability) ? saved.availability : 'consultar';
    }
    render(); show();
  } catch {
    // El catálogo sigue disponible. Los campos pendientes conservan «Por confirmar».
    const notice = document.querySelector('.notice');
    if (notice) notice.textContent = 'Consulta por WhatsApp el precio y la disponibilidad actual de tu armazón.';
  }
}
refreshCatalogFields();
