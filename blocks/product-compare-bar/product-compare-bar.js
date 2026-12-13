import { events } from '@dropins/tools/event-bus.js';
import { search } from '@dropins/storefront-product-discovery/api.js';
import { tryGenerateAemAssetsOptimizedUrl } from '@dropins/tools/lib/aem/assets.js';
import { readBlockConfig } from '../../scripts/aem.js';
import '../../scripts/initializers/search.js';

export default async function decorate(block) {
  const target = readBlockConfig(block)['compare-page'];
  const products = new Map();
  const skus = [...new Set((new URL(window.location.href).searchParams.get('compare') || '')
    .split(',').map((sku) => sku.trim()).filter(Boolean))].slice(0, 3);
  let restoring = true;
  const list = document.createElement('ul');
  list.setAttribute('aria-label', 'Selected products');
  list.tabIndex = 0;
  const compare = document.createElement('a');
  block.replaceChildren(list);
  block.setAttribute('role', 'region');
  block.setAttribute('aria-label', 'Product comparison selection');
  block.setAttribute('aria-live', 'polite');
  block.hidden = true;

  if (typeof target === 'string' && target.trim()) {
    compare.href = target.trim();
    if (['http:', 'https:'].includes(compare.protocol)) block.appendChild(compare);
    else console.warn('Product compare bar: unsafe Compare Page; Compare link omitted.');
  } else console.warn('Product compare bar requires a Compare Page row; Compare link omitted.');

  const destination = compare.parentElement ? new URL(compare.href) : null;
  const update = () => {
    const selection = [...products.keys()].join(',');
    compare.textContent = `Compare (${products.size})`;
    block.hidden = products.size === 0;
    if (destination) {
      destination.searchParams.set('compare', selection);
      compare.href = destination.href;
    }
    if (!restoring) {
      const url = new URL(window.location.href);
      url.searchParams.set('compare', selection);
      window.history.replaceState(window.history.state, '', url);
    }
  };

  const addProduct = (product) => {
    if (!product || typeof product.sku !== 'string' || !product.sku.trim()
      || typeof product.name !== 'string') {
      console.warn('Invalid compare/products payload.', product);
      return;
    }
    if (products.has(product.sku) || products.size === 3) return;
    const item = document.createElement('li');
    const origin = document.activeElement;
    const image = document.createElement('img');
    image.alt = '';
    image.width = 48;
    image.height = 48;
    const name = document.createElement('span');
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Remove';
    const setDetails = (details) => {
      image.hidden = !(typeof details.image === 'string' && details.image);
      if (typeof details.image === 'string' && details.image) {
        image.src = tryGenerateAemAssetsOptimizedUrl(
          details.image,
          encodeURIComponent(product.sku),
          { width: 48, height: 48 },
        );
      }
      name.textContent = details.name;
      name.title = details.name;
      remove.setAttribute('aria-label', `Remove ${details.name} from comparison`);
    };
    setDetails(product);
    remove.addEventListener('click', () => {
      const next = item.nextElementSibling || item.previousElementSibling;
      products.delete(product.sku);
      item.remove();
      update();
      (next?.querySelector('button') || origin)?.focus();
    });
    item.append(image, name, remove);
    products.set(product.sku, { setDetails });
    list.appendChild(item);
    update();
  };
  events.on('compare/products', addProduct);
  skus.forEach((sku) => addProduct({ sku, name: `${sku} (loading)` }));
  restoring = false;
  if (!skus.length) return;
  update();

  let items;
  try {
    ({ items } = await search({
      filter: [{ attribute: 'sku', in: skus }],
      pageSize: skus.length,
    }, { scope: 'product-compare-bar' }));
  } catch (error) {
    console.error('Unable to restore comparison product details.', error);
    skus.forEach((sku) => products.get(sku)?.setDetails({ name: `${sku} (details unavailable)` }));
    return;
  }
  const returned = new Map(items.map((product) => [product.sku, product]));
  skus.forEach((sku) => {
    const product = returned.get(sku);
    products.get(sku)?.setDetails({
      name: product?.name || `${sku} (not found)`,
      image: product?.images[0]?.url,
    });
  });
}
