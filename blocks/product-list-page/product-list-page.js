// Product Discovery Dropins
import SearchResults from '@dropins/storefront-product-discovery/containers/SearchResults.js';
import Facets from '@dropins/storefront-product-discovery/containers/Facets.js';
import SortBy from '@dropins/storefront-product-discovery/containers/SortBy.js';
import Pagination from '@dropins/storefront-product-discovery/containers/Pagination.js';
import { render as provider } from '@dropins/storefront-product-discovery/render.js';
import { Button, Icon, provider as UI } from '@dropins/tools/components.js';
import { search } from '@dropins/storefront-product-discovery/api.js';
// Wishlist Dropin
import { WishlistToggle } from '@dropins/storefront-wishlist/containers/WishlistToggle.js';
import { render as wishlistRender } from '@dropins/storefront-wishlist/render.js';
// Cart Dropin
import * as cartApi from '@dropins/storefront-cart/api.js';
import { tryRenderAemAssetsImage } from '@dropins/tools/lib/aem/assets.js';
// Event Bus
import { events } from '@dropins/tools/event-bus.js';
// AEM
import { readBlockConfig } from '../../scripts/aem.js';
import { fetchPlaceholders, getProductLink } from '../../scripts/commerce.js';
import { getSearchStateFromUrl, applySearchStateToUrl } from './search-url.js';

// Initializers
import '../../scripts/initializers/search.js';
import '../../scripts/initializers/wishlist.js';

// Older Product Discovery versions omit the SDK's container metadata.
SearchResults.displayName ||= 'SearchResults';

export default async function decorate(block) {
  const labels = await fetchPlaceholders();

  const config = readBlockConfig(block);
  const pageSize = parseInt(config.pagesize, 10) || 9;

  // This dollar amount must match the approval threshold actually enforced in Commerce.
  // Nothing here keeps the authored amount and Commerce enforcement in sync.
  const authoredApprovalThreshold = config['approval-threshold'];
  let approvalThreshold = 500;
  if (authoredApprovalThreshold !== undefined
    && !(typeof authoredApprovalThreshold === 'string' && authoredApprovalThreshold.trim() === '')) {
    const threshold = typeof authoredApprovalThreshold === 'string'
      && /^\d+(?:\.\d+)?$/.test(authoredApprovalThreshold.trim())
      ? Number(authoredApprovalThreshold) : NaN;
    if (Number.isFinite(threshold) && threshold >= 0) {
      approvalThreshold = threshold;
    } else {
      console.warn('Invalid Approval Threshold; using $500.', authoredApprovalThreshold);
    }
  }
  const approvalAmount = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 20,
  }).format(approvalThreshold);
  const renderApprovalDisclaimer = (ctx) => {
    const el = document.createElement('div');
    el.className = 'approval-disclaimer';
    el.textContent = `Orders over ${approvalAmount} are reviewed and manually approved before they ship.`;
    ctx.appendChild(el);
  };

  const fragment = document.createRange().createContextualFragment(`
    <div class="search__wrapper">
      <div class="search__result-info"></div>
      <div class="search__view-facets"></div>
      <div class="search__facets"></div>
      <div class="search__product-sort"></div>
      <div class="search__product-list"></div>
      <div class="search__pagination"></div>
    </div>
  `);

  const $resultInfo = fragment.querySelector('.search__result-info');
  const $viewFacets = fragment.querySelector('.search__view-facets');
  const $facets = fragment.querySelector('.search__facets');
  const $productSort = fragment.querySelector('.search__product-sort');
  const $productList = fragment.querySelector('.search__product-list');
  const $pagination = fragment.querySelector('.search__pagination');

  block.innerHTML = '';
  block.appendChild(fragment);

  const priceForm = document.createElement('form');
  priceForm.className = 'search__price-filter';
  priceForm.setAttribute('aria-label', 'Filter by price');
  const [minimumPrice, maximumPrice] = ['Minimum price', 'Maximum price'].map((text) => {
    const label = document.createElement('label');
    label.textContent = text;
    const input = document.createElement('input');
    input.type = 'number';
    input.min = '0';
    input.step = '0.01';
    input.required = true;
    label.appendChild(input);
    priceForm.appendChild(label);
    return input;
  });
  minimumPrice.value = '0';
  const applyPrice = document.createElement('button');
  applyPrice.type = 'submit';
  applyPrice.textContent = 'Apply price filter';
  applyPrice.disabled = true;
  const clearPrice = document.createElement('button');
  clearPrice.type = 'button';
  clearPrice.className = 'secondary';
  clearPrice.textContent = 'Clear price filter';
  clearPrice.disabled = true;
  const priceStatus = document.createElement('p');
  priceStatus.className = 'search__price-filter-status';
  priceStatus.setAttribute('role', 'status');
  priceForm.append(applyPrice, clearPrice, priceStatus);
  const $facetList = document.createElement('div');
  $facets.append(priceForm, $facetList);

  let currentSearchRequest = null;
  let updatingPrice = false;
  const updatePriceFilter = async (range) => {
    if (!currentSearchRequest) {
      console.error('Cannot update price filter before search is ready.');
      priceStatus.textContent = 'Search is not ready. Try again.';
      return;
    }
    const filter = currentSearchRequest.filter.filter((item) => item.attribute !== 'price');
    if (range) filter.push({ attribute: 'price', range });
    updatingPrice = true;
    applyPrice.disabled = true;
    clearPrice.disabled = true;
    priceStatus.textContent = 'Updating results...';
    try {
      await search({ ...currentSearchRequest, currentPage: 1, filter });
      priceStatus.textContent = range ? 'Price filter applied.' : 'Price filter cleared.';
    } catch (error) {
      console.error('Error updating price filter', error);
      priceStatus.textContent = 'Unable to update results. Try again.';
    } finally {
      updatingPrice = false;
      applyPrice.disabled = false;
      clearPrice.disabled = false;
    }
  };
  priceForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const from = minimumPrice.valueAsNumber;
    const to = maximumPrice.valueAsNumber;
    maximumPrice.setCustomValidity(
      Number.isFinite(from) && Number.isFinite(to) && from <= to
        ? '' : 'Maximum price must be greater than or equal to minimum price.',
    );
    if (priceForm.reportValidity()) updatePriceFilter({ from, to });
  });
  [minimumPrice, maximumPrice].forEach((input) => {
    input.addEventListener('input', () => maximumPrice.setCustomValidity(''));
  });
  clearPrice.addEventListener('click', () => updatePriceFilter());

  // Add url path back to the block for enrichment, incase enrichment block is
  // executed after the plp block and block config is not available
  if (config.urlpath) {
    block.dataset.urlpath = config.urlpath;
  }

  const searchState = getSearchStateFromUrl(new URL(window.location.href));

  // Default visibility filter for all of our requests
  const visibilityFilter = { attribute: 'visibility', in: ['Search', 'Catalog, Search'] };
  const userFilters = searchState.filter.filter((f) => f.attribute !== 'visibility');

  // Normalize URL (e.g. pipe-separated filter values)
  const normalizedUrl = new URL(window.location.href);
  applySearchStateToUrl(normalizedUrl, searchState);
  window.history.replaceState({}, '', normalizedUrl.toString());

  // Request search based on the page type on block load
  if (config.urlpath) {
    // If it's a category page...
    await search({
      phrase: '', // search all products in the category
      currentPage: searchState.currentPage,
      pageSize,
      sort: searchState?.sort?.length ? searchState.sort : [{ attribute: 'position', direction: 'DESC' }],
      filter: [
        { attribute: 'categoryPath', eq: config.urlpath }, // Add category filter
        // Always add visibility filter to the request
        visibilityFilter,
        ...userFilters,
      ],
    }).catch(() => {
      console.error('Error searching for products');
    });
  } else {
    // Search page: dropin uses only the request (no URL parsing).
    await search({
      phrase: searchState.phrase,
      currentPage: searchState.currentPage,
      pageSize,
      sort: searchState.sort,
      // Always add visibility filter to the request
      filter: [visibilityFilter, ...userFilters],
    }).catch((e) => {
      console.error('Error searching for products', e);
    });
  }

  const requiresPdpConfiguration = (product) => product.typename === 'ComplexProductView'
    || product.attributes?.some((attr) => attr.name === 'ac_giftcard');

  const getAddToCartButton = (product) => {
    const productName = product.name || product.sku;
    const addToCartLabel = `${labels.Global?.AddProductToCart} ${productName}`;

    if (requiresPdpConfiguration(product)) {
      const button = document.createElement('div');
      UI.render(Button, {
        'aria-label': addToCartLabel,
        children: labels.Global?.AddProductToCart,
        icon: Icon({ source: 'Cart' }),
        href: getProductLink(product.urlKey, product.sku),
        variant: 'primary',
      })(button);
      return button;
    }
    const button = document.createElement('div');
    UI.render(Button, {
      'aria-label': addToCartLabel,
      children: labels.Global?.AddProductToCart,
      icon: Icon({ source: 'Cart' }),
      onClick: () => cartApi.addProductsToCart([{ sku: product.sku, quantity: 1 }]),
      variant: 'primary',
      disabled: !product.inStock,
    })(button);
    return button;
  };

  await Promise.all([
    // Sort By
    provider.render(SortBy, {})($productSort),

    // Pagination
    provider.render(Pagination, {
      onPageChange: () => {
        // scroll to the top of the page
        window.scrollTo({ top: 0, behavior: 'smooth' });
      },
    })($pagination),

    // View Facets Button
    UI.render(Button, {
      children: labels.Global?.Filters || 'Filters',
      'aria-expanded': false,
      icon: Icon({ source: 'Burger' }),
      variant: 'secondary',
      onClick: () => {
        const visible = $facets.classList.toggle('search__facets--visible');
        $viewFacets.querySelector('button').setAttribute('aria-expanded', String(visible));
      },
    })($viewFacets),

    // Facets
    provider.render(Facets, {})($facetList),
    // Product List
    provider.render(SearchResults, {
      routeProduct: (product) => getProductLink(product.urlKey, product.sku),
      slots: {
        ProductImage: (ctx) => {
          const { product, defaultImageProps } = ctx;
          const anchorWrapper = document.createElement('a');
          anchorWrapper.href = getProductLink(product.urlKey, product.sku);
          anchorWrapper.setAttribute('aria-label', product.name || product.sku);

          tryRenderAemAssetsImage(ctx, {
            alias: product.sku,
            imageProps: defaultImageProps,
            wrapper: anchorWrapper,
            params: {
              width: defaultImageProps.width,
              height: defaultImageProps.height,
            },
          });
        },
        ProductActions: (ctx) => {
          const actionsWrapper = document.createElement('div');
          actionsWrapper.className = 'product-discovery-product-actions';
          // Add to Cart Button
          const addToCartBtn = getAddToCartButton(ctx.product);
          addToCartBtn.className = 'product-discovery-product-actions__add-to-cart';
          // Wishlist Button
          const $wishlistToggle = document.createElement('div');
          $wishlistToggle.classList.add('product-discovery-product-actions__wishlist-toggle');
          wishlistRender.render(WishlistToggle, {
            product: ctx.product,
            variant: 'tertiary',
          })($wishlistToggle);
          actionsWrapper.appendChild(addToCartBtn);
          actionsWrapper.appendChild($wishlistToggle);
          ctx.replaceWith(actionsWrapper);
          const compareButton = document.createElement('div');
          UI.render(Button, {
            children: 'Add to compare',
            variant: 'secondary',
            type: 'button',
            'aria-label': `Add to compare ${ctx.product.name}`,
            onClick: () => {
              const { sku, name, images } = ctx.product;
              const payload = { sku, name, image: images[0]?.url };
              events.emit('compare/products', payload);
              // eslint-disable-next-line no-console
              console.log('compare/products', payload);
            },
          })(compareButton);
          ctx.appendChild(compareButton);
        },
        Header: renderApprovalDisclaimer,
        NoResults: renderApprovalDisclaimer,
      },
    })($productList),
  ]);

  // Listen for search results (event is fired before the block is rendered; eager: true)
  events.on('search/result', (payload) => {
    currentSearchRequest = payload.request;
    const priceRange = payload.request.filter.find((item) => item.attribute === 'price')?.range;
    minimumPrice.value = String(priceRange?.from ?? 0);
    maximumPrice.value = priceRange ? String(priceRange.to) : '';
    if (!updatingPrice) {
      applyPrice.disabled = false;
      clearPrice.disabled = false;
    }
    const totalCount = payload.result?.totalCount || 0;

    block.classList.toggle('product-list-page--empty', totalCount === 0);

    // Results Info
    $resultInfo.innerHTML = payload.request?.phrase
      ? `${totalCount} results found for <strong>"${payload.request.phrase}"</strong>.`
      : `${totalCount} results found.`;

    // Update the view facets button with the number of filters
    if (payload.request.filter.length > 0) {
      $viewFacets.querySelector('button').setAttribute('data-count', payload.request.filter.length);
    } else {
      $viewFacets.querySelector('button').removeAttribute('data-count');
    }
  }, { eager: true });

  // Listen for search results (event is fired after the block is rendered; eager: false)
  // URL is owned by this project; update it when search state changes.
  events.on('search/result', (payload) => {
    const url = new URL(window.location.href);
    applySearchStateToUrl(url, payload.request);
    window.history.pushState({}, '', url.toString());
  }, { eager: false });
}
