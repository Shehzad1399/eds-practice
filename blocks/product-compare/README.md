# Product Compare

Reads an authored SKU list and fetches up to three products using Product
Discovery's `search()` API. It renders a comparison table with one column per
requested SKU and rows for Image, Name,
Price, and optional authored attributes. SDK `Image` and `PriceRange` components
render the image and price cells; the block does not build raw image or price markup.
The SDK's AEM Assets URL helper handles asset delivery URLs when enabled. Image
props and responsive parameters include both width and height (300) to avoid
invalid generated dimensions.

Author a two-column block table with a merged header named **Product Compare**:

```text
Product Compare
SKUs    ADB125,ADB160,ADB215
Attributes    color,size
```

`SKUs` is required unless the URL contains `compare`; `Attributes` is optional.
Both are comma-separated text. A present `compare` query parameter takes priority
over authored SKUs, including an empty parameter (which renders no products).
URL selections are deduplicated and capped at three; authored order is unchanged.
Attribute names must match the returned `product.attributes[].name` values
exactly. Returned labels name the rows when available. Blank attribute names are
ignored, duplicates are removed, and unavailable values show "Not available".
Arrays display as comma-separated values and objects as JSON text.

For this catalog, a working example is `SKUs: 24-WG085,24-WG086` with
`Attributes: weight`. No block variations are defined.

Values are trimmed, empty entries are ignored, and order is preserved. More than
three SKUs logs a console warning and searches only the first three. An empty value
renders empty text without searching; a missing or non-text SKUs value logs a
warning and clears the block.

Requested SKUs without a matching returned item are retained in the block's
`data-missing-skus` attribute as a JSON array. Columns retain requested SKU order.
Each missing SKU keeps its column with a "Not found" cell spanning
all attribute rows. A failed search logs an error and displays a retry notice,
without treating the requested SKUs as missing.

The pinned `@dropins/tools` 2.0.1 `PriceRange` expects numeric `minimumAmount` and
`maximumAmount`, plus `currency`. The block uses final amount values for simple
products and minimum/maximum final amounts for ranged products. Missing image or
price data displays an explicit unavailable notice; SDK mount failures are logged
and display a notice in the affected cell.

The table has a caption and scoped row/column headers. On narrow screens, its
focusable region scrolls horizontally instead of overflowing the page.

The block imports the existing search initializer so it works without a Product
List Page block. Searches use the `product-compare` scope to avoid updating the
page's existing SearchResults, filters, sorting, and pagination. The block reads
the `compare` URL parameter but does not write it or use local storage.
