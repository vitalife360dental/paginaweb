import { getStore } from '@netlify/blobs';
import products from '../../catalogo-optica/products.json' with { type: 'json' };
import { createHandler } from '../lib/catalog-admin.mjs';

export default createHandler({
  store: () => getStore({ name: 'vitalife-catalog-production', consistency: 'strong' }),
  ids: products.map(product => product.id)
});
