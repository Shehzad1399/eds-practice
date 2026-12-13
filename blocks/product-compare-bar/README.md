# Product Compare Bar

Author a two-column block table with a merged `Product Compare Bar` header:

```text
Product Compare Bar
Compare Page    /back-to-school
```

The fixed strip appears after `compare/products` supplies `{ sku, name, image }`.
It keeps up to three unique SKUs in memory; duplicate and overflow additions are
ignored. Products can be removed, and an empty selection hides the strip.
Images use the shared AEM Assets URL helper.

`Compare (N)` links only to the authored page. Missing, blank, non-text, or unsafe
targets produce a console warning and omit the link without disabling selection.
Every addition/removal updates the current URL's comma-separated `compare`
parameter with `replaceState`, preserving other parameters and the hash. The
Compare link carries that selection while retaining the authored target's own
parameters and hash. Removing every product leaves `compare=` intentionally empty.

On refresh, URL SKUs restore the strip and a separate `product-compare-bar` search
scope fetches their names/images without changing the product grid. Missing SKUs
remain removable with a "not found" label; failed restoration is logged and shows
"details unavailable". Removing products during restoration does not re-add them.
There is no local storage. Add this block to the same document as Product List
Page, then Preview to make it available locally.
