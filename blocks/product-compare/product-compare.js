import { search } from '@dropins/storefront-product-discovery/api.js';
import { Image, PriceRange, provider as UI } from '@dropins/tools/components.js';
import { tryGenerateAemAssetsOptimizedUrl } from '@dropins/tools/lib/aem/assets.js';
import { readBlockConfig } from '../../scripts/aem.js';
import '../../scripts/initializers/search.js';

function formatAttributeValue(value) {
  if (value === undefined || value === null || value === '') return 'Not available';
  if (Array.isArray(value)) return value.map(formatAttributeValue).join(', ') || 'Not available';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export default async function decorate(block) {
  delete block.dataset.missingSkus;
  const { skus: authoredSkus, attributes: authoredAttributes } = readBlockConfig(block);
  const selectedSkus = new URL(window.location.href).searchParams.get('compare');
  const configuredSkus = selectedSkus ?? authoredSkus;
  if (typeof configuredSkus !== 'string') {
    console.warn('Product compare requires a comma-separated SKUs row.');
    block.textContent = '';
    return;
  }

  const values = configuredSkus.split(',').map((sku) => sku.trim()).filter(Boolean);
  const parsedSkus = selectedSkus === null ? values : [...new Set(values)];
  if (parsedSkus.length > 3) {
    console.warn('Product compare supports up to 3 SKUs; ignoring additional SKUs.');
  }
  const skus = parsedSkus.slice(0, 3);
  const attributes = typeof authoredAttributes === 'string'
    ? [...new Set(authoredAttributes.split(',').map((name) => name.trim()).filter(Boolean))] : [];
  if (authoredAttributes !== undefined && typeof authoredAttributes !== 'string') {
    console.warn('Product compare Attributes must be comma-separated text; ignoring Attributes.');
  }
  block.textContent = '';
  if (skus.length === 0) {
    block.dataset.missingSkus = '[]';
    return;
  }

  let result;
  try {
    // Keep comparison searches from replacing the page's product grid.
    result = await search({
      filter: [{ attribute: 'sku', in: skus }],
      pageSize: skus.length,
    }, { scope: 'product-compare' });
  } catch (error) {
    console.error('Unable to load products for comparison.', error);
    block.textContent = 'Unable to load products for comparison. Please try again.';
    return;
  }

  const { items } = result;
  const productsBySku = new Map(items.map((item) => [item.sku, item]));
  const missingSkus = skus.filter((sku) => !productsBySku.has(sku));
  block.dataset.missingSkus = JSON.stringify(missingSkus);

  const rows = [
    { label: 'Image', field: 'image' },
    { label: 'Name', field: 'name' },
    { label: 'Price', field: 'price' },
    ...attributes.map((name) => ({
      label: items.flatMap((product) => product.attributes)
        .find((attribute) => attribute.name === name)?.label || name,
      attribute: name,
    })),
  ];
  const table = document.createElement('table');
  const caption = document.createElement('caption');
  caption.textContent = 'Product comparison';
  const head = document.createElement('thead');
  const headings = document.createElement('tr');
  const attributeHeading = document.createElement('th');
  attributeHeading.scope = 'col';
  attributeHeading.textContent = 'Attribute';
  headings.appendChild(attributeHeading);
  skus.forEach((sku) => {
    const heading = document.createElement('th');
    heading.scope = 'col';
    heading.textContent = sku;
    headings.appendChild(heading);
  });
  head.appendChild(headings);
  const body = document.createElement('tbody');
  const mounts = [];
  rows.forEach((definition, rowIndex) => {
    const row = document.createElement('tr');
    const heading = document.createElement('th');
    heading.scope = 'row';
    heading.textContent = definition.label;
    row.appendChild(heading);
    skus.forEach((sku) => {
      const product = productsBySku.get(sku);
      if (!product && rowIndex > 0) return;

      const cell = document.createElement('td');
      cell.dataset.sku = sku;
      cell.dataset.attribute = definition.attribute || definition.field;
      row.appendChild(cell);
      if (!product) {
        cell.rowSpan = rows.length;
        cell.className = 'product-compare__not-found';
        cell.textContent = 'Not found';
      } else if (definition.attribute) {
        cell.textContent = formatAttributeValue(product.attributes
          .find((attribute) => attribute.name === definition.attribute)?.value);
      } else if (definition.field === 'name') {
        cell.textContent = product.name;
      } else if (definition.field === 'image') {
        const src = product.images[0]?.url;
        if (src) {
          mounts.push({
            component: Image,
            props: {
              src: tryGenerateAemAssetsOptimizedUrl(src, encodeURIComponent(product.sku), {
                width: 300,
                height: 300,
              }),
              alt: product.name,
              width: 300,
              height: 300,
              params: { width: 300, height: 300 },
              className: 'product-compare__image',
            },
            cell,
            sku,
            label: 'Image',
          });
        } else cell.textContent = 'Image unavailable';
      } else if (definition.field === 'price') {
        const minimum = product.price?.final?.amount ?? product.priceRange?.minimum?.final?.amount;
        const maximum = product.price?.final?.amount ?? product.priceRange?.maximum?.final?.amount;
        if (minimum && maximum) {
          mounts.push({
            component: PriceRange,
            props: {
              currency: minimum.currency,
              minimumAmount: minimum.value,
              maximumAmount: maximum.value,
              locale: document.documentElement.lang || 'en-US',
            },
            cell,
            sku,
            label: 'Price',
          });
        } else cell.textContent = 'Price unavailable';
      }
    });
    body.appendChild(row);
  });
  table.append(caption, head, body);
  block.setAttribute('role', 'region');
  block.setAttribute('aria-label', 'Product comparison');
  block.tabIndex = 0;
  block.appendChild(table);
  await Promise.all(mounts.map(async ({
    component, props, cell, sku, label,
  }) => {
    try {
      await UI.render(component, props)(cell);
    } catch (error) {
      console.error(`Unable to render comparison ${label.toLowerCase()} for ${sku}.`, error);
      cell.textContent = `${label} unavailable`;
    }
  }));
}
