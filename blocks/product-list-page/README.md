# Product List Page Block

## Overview

The Product List Page block powers search and category listing pages using the storefront-product-discovery dropin. It renders faceted search results with sort, filters, pagination, product cards (with add-to-cart and wishlist), and keeps the URL in sync with search state. The block supports two modes: **search page** (full-text search with optional filters) and **category page** (products in a category, optionally filtered).

## Configuration Options

Block configuration is read via `readBlockConfig(block)`.

| Option   | Effect |
|----------|--------|
| `urlpath` | When set, the block runs in **category page** mode: it filters by `categoryPath` and shows all products in that category. When absent, the block runs in **search page** mode and uses the `q` URL parameter as the search phrase. The value is also stored on the block as `data-urlpath` for use by other blocks (e.g. enrichment). |
| `pageSize` | Number of products per page. Defaults to `9` if not set or invalid. |
| `Approval Threshold` | Non-negative USD amount shown in the informational approval notice above the product grid. Missing or blank values default to `500`; invalid values log a warning and use `500`. |

Author the threshold as plain numeric text in the block's two-column table:

```text
Product List Page
urlpath              gear/fitness-equipment
Approval Threshold   500
```

The notice uses the `SearchResults` `Header` slot for the grid and the `NoResults`
slot for empty/error results, preserving the built-in message. It displays the configured
policy independently of the shopper's cart. It does not enforce approval, block
checkout, or synchronize with Commerce. Keep the authored dollar amount aligned
with the actual approval policy enforced in Commerce. Preview updated content to
change the amount without redeploying code.

## Integration

### URL Parameters

Search state is read from and written to the URL by this project (see `search-url.js`). The dropin does not parse the URL.

| Parameter | Description |
|-----------|-------------|
| `q`       | Search phrase (search page only). |
| `page`    | Current page number (1-based). |
| `sort`    | Sort spec: comma-separated `attribute_DIRECTION` (e.g. `price_ASC,name_DESC`). |
| `filter`  | Filters: pipe-separated segments. Each segment is `attribute:value`; multiple values for the same attribute use multiple segments (e.g. `categories:val1\|categories:val2`). Supports `in` (single/multi-value) and numeric `range` (e.g. `price:0-100`). |

On load, the block normalizes the URL (e.g. filter format) with `replaceState`. After each search result, it updates the URL with `pushState` so the address bar reflects the current request.

### Events

#### Event Listeners

- `events.on('search/result', callback, { eager: true })` – Runs before the block re-renders. Updates empty-state class, result count text, and the facets button’s filter count.
- `events.on('search/result', callback, { eager: false })` – Runs after the block is rendered. Writes the search request (phrase, page, sort, filter) to the URL and calls `history.pushState`.

#### Emitted Events

Each product card's **Add to compare** button emits `compare/products` with
`{ sku, name, image }`, where `image` is the first catalog image URL (or `undefined`
when unavailable). The same payload is logged to the console for verification.
No compare listener, selection state, or bar UI is implemented.

### Local Storage

This block does not use localStorage.

## Behavior Patterns

### Container Overlays

The block supplies `SearchResults.displayName` only when it is missing in an older
Product Discovery version. The SDK uses this metadata to label the actual mounted
container when `DROPINS.showOverlays(true)` is enabled; the disclaimer remains
inside its `Header` slot (or `NoResults` slot for empty/error results).

### Price Filtering

Native Minimum price and Maximum price controls complement catalog-provided facets,
including categories whose search response has no facet buckets. Both bounds are
required, non-negative, and the maximum must be at least the minimum. Apply sends
a real `price` range to Commerce search, retaining the category, visibility, sorting,
and other filters while resetting pagination to page 1. Clear removes only the
price filter. Values stay synchronized with URL/search state.

On mobile, open **Filters** to access the controls. They remain available for empty
results so shoppers can change or clear a range. Request failures are logged and
shown in the form's status message. No facets or product results are fabricated.

### Page Modes

- **Category page** (`config.urlpath` set): Initial search uses an empty phrase, `categoryPath` filter, visibility filter, and any sort/filter from the URL. Products are scoped to the category.
- **Search page** (no `urlpath`): Initial search uses `q` as the phrase, visibility filter, and sort/filter from the URL.

A visibility filter `{ attribute: 'visibility', in: ['Search', 'Catalog, Search'] }` is always added to the request; it is not persisted in the URL but is included when syncing the URL after each result.

### User Interaction Flows

1. **Initial load**: Block reads URL via `getSearchStateFromUrl`, normalizes the URL, then calls `search()` with phrase, page, sort, and filter (including visibility and, on category pages, categoryPath).
2. **Sort change**: User changes sort via SortBy; dropin calls `search()` with updated sort; block receives `search/result` and updates the URL.
3. **Filter change**: User toggles facets; dropin calls `search()` with updated filter; block updates result count and URL.
4. **Pagination**: User changes page; dropin calls `search()` with new page; block scrolls to top and URL is updated.
5. **Add to cart / wishlist**: Product cards include add-to-cart and wishlist actions; cart and wishlist behavior are handled by their respective dropins. For simple products, the add-to-cart button is disabled when `product.inStock` is falsy. Complex products always link to the PDP where stock is validated by the PDP drop-in.

### Error Handling

- **Search API errors**: Initial `search()` calls are wrapped in `.catch()`; errors are logged with `console.error('Error searching for products', e)`. The block does not show an inline error UI; the dropin may show its own state.
- **Price filter errors**: Failed filter requests are logged and shown in the form's status message; controls are re-enabled so shoppers can retry or clear the range.
- **Missing payload**: Result count and filter-count updates guard with `payload.result?.totalCount`, `payload.request?.phrase`, and `payload.request.filter.length` where appropriate.
