# Palm UI Navigation

Tabs, pagination, tree views and responsive navigation menus for native DOM applications. Also provides standalone models for navigation state, lazy tree loading, virtual rows and active-item indicators.

## Setup

Source-package documentation for 0.1.0; registry availability is not assumed. Obtain compatible source-built archives of core, tokens, styles, popover, modal, navigation; the [gallery bootstrap](https://github.com/palmui/palmui.github.io/blob/main/scripts/bootstrap.mjs) records a pinned dependency set and packaging order. Install the matching archives in the consumer application. Core must export `activeElementInTree` and `canRestoreFocus`. For styled DOM controls, import:

```ts
import '@palmui/tokens/palm.css';
import '@palmui/styles/index.css';
import '@palmui/navigation/styles.css';
```

## Usage

```ts
import { paginationItems } from '@palmui/navigation';

const pages = paginationItems(20, 10);
console.log(pages);
```

For interactive pagination, mount into a connected host with `mountPagination`. The app owns routing and must update the active page after navigation.

## API overview

- `mountTabs(root, tablist, [{value,tab,panel}], options)`: existing tab buttons and panels must have unique IDs. Supports selection, keyboard navigation, focus restoration and an optional Palm indicator.
- `mountPagination(root, {total,page,hrefForPage,onChange})`: owns generated pagination controls. Links use native navigation; update the page from routing state. Button mode supports keyboard navigation.
- `mountTreeView(root, {nodes,selectionMode,expanded,onActivate})`: tree data, expansion, filtering and single/multiple/check selection. Optional `loadChildren(node, { signal })` loads branches with `hasChildren` once, validates global IDs, supports retries and aborts pending loads on destroy. Filtering searches loaded nodes only. Pass `virtual: { height: 320 }` to render a measured, overscanned window of variable-height rows; keyboard navigation still addresses the full visible tree. Custom icon/row rendering is not part of this binding.

TreeView defaults to single selection: initial `selected` and `setSelected(keys)` retain only the first known key in caller order in `single` mode (or no key if none is known). Other modes retain all unique known keys in caller order. Programmatic setters are silent. Destroy releases event listeners and observers; pagination and tree remove their generated children. Use the existing Palm CSS classes and accessible labels.

`mountNavMenu(root, [{value,trigger,panel?,content?}], options)` enhances existing website navigation. Each disclosure trigger is a button with its own identified panel and inner content. It shares popup geometry with @palmui/popover, supports pointer delays, keyboard focus, outside dismissal and an inline mode for responsive layouts. Use `data-nav-value` on selectable entries and `data-close-on-select="false"` to retain the panel. Native links are not intercepted. Tab entry and panel boundaries skip entries with negative tabindex; arrow navigation can still focus programmatically focusable links and controls. The application chooses when to call `setMode('inline')` and owns any mobile drawer, icons and custom animated indicator.

The generic `createTreeLoader` API can also be reused by framework adapters. Its async callbacks publish loading/loaded/error state; a rejected or invalid load is retryable, and successfully loaded topology is cached for the binding lifetime: the loader snapshots the provider response and every nested child list, retains the original node objects, and publishes them only after validating the entire batch. Mutating provider arrays after validation does not change the loaded tree.

The native virtual window retains the focused row, measures rendered heights with ResizeObserver and adjusts the scroll anchor when estimates are corrected. Optional estimatedRowHeight and overscan tune the window. Without ResizeObserver it uses the configured estimate.

## Responsive NavMenu

`mountResponsiveNavMenu({ root, desktopHost, content, toggle, inlineHost, drawer? }, entries, options)` extends the native menu with a container-width breakpoint (default 600px). `content` starts inside `desktopHost` and contains the existing menu entries and actions; the same subtree moves into `inlineHost` or `drawer.host` without cloning, preserving input values and node identity. Add `data-native-nav-host` to the desktop host and use the standard Palm toggle and inline host classes. Place the toggle inside the navigation root but outside both hosts (and outside the drawer dialog, if supplied); a toggle nested under the desktop host would become unreachable on mobile and is rejected before mount. The inline host and drawer require distinct IDs. Supply a closed Palm native dialog, its own panel and body as `drawer`, and import `@palmui/modal/styles.css` for drawer mode. The shared modal binding manages top-layer presentation, focus, Escape and scroll locks. Drawer mode is the default when a drawer is supplied; `mobileMode:'inline'` opts out. `setMobileOpen` is silent; user and native dismissal changes call `onMobileOpenChange`. Destroy restores the content to the desktop host, releases observers/listeners and closes the drawer. The responsive breakpoint force-closes the drawer without waiting for exit motion.

NavMenu supports `value`, `currentPath`, `setValue`, `setCurrentPath`, `activeValue` and `onValueChange`. Give panel entries `data-nav-value` and either a real href or `data-nav-href`; root triggers may supply `href` in their entry record. `currentPath` overrides the selection for active styling. `indicator` supports all four Palm variants; for shared pill/underline supply a `.palm-ui-nav-menu__indicator` inside the track (or pass the elements explicitly). `anchor`, `align` and `scrollBehavior` configure the shared positioner. Programmatic value setters are silent. `measureIndicatorRect` is shared by native tabs and menus and can be reused by adapters.

Duplicate IDs and cycles encountered by the model are rejected; visible-row traversal checks the visible topology. Featured menu entries now participate in both current-path and active-root selection.

Tabs supports `animateContent` (default true) with the shared `createContentMotion` engine. Supply a content wrapper or use `.palm-ui-tabs__content`; the binding retains the actual panels and form state, honors reduced motion and animates the incoming content in logical direction. Panels have distinct IDs, inert/hidden state and keyboard access. Duplicate live mounts are rejected. Destroy cancels only animations owned by the binding.

Pagination supports `animated` (default true), shared rolling digits, previous/next SVG icons and stable keyed page controls. In compact/narrow containers the icon remains visible after the text is hidden. Keyboard shortcuts in button mode apply only to the pagination root and enabled controls in the generated layout; caller-owned controls outside that layout retain their events. Native links retain their default navigation; use setPage after route changes. `labels.page` accepts a string or the legacy page-label callback, `labels.pageLabel` accepts a per-page callback and `labels.of` localizes the counter. `labels.status` customizes the persistent live region. Programmatic setters remain silent and native button/keyboard selection emits onChange. If a label or URL callback throws during an update, the last successfully presented state is retained and the original error propagates. The operation can be retried; a newer successfully presented nested update is never rolled back. State changes requested synchronously during a native DOM mutation are applied after that mutation, before the enclosing update returns. Only the latest accepted user request emits onChange.

TreeView accepts optional `searchInput` and `statusElement` outside the tree. The binding connects input filtering and ArrowDown focus entry, synchronizes programmatic queries, exposes `visibleCount`, and writes localized `emptyLabel` / `noResultsLabel` into the caller-owned live region. These bindings and original ARIA attributes are released on destroy. When filtering removes the focused row, focus follows an enabled result, the search input, or a temporary TreeView tab stop if no usable search exists. Returning results restore row focus only while the tree still owns focus. The temporary host tab stop is removed when enabled rows return, restoring any caller tabindex. The status region is independent of the tree role. Duplicate live mounts are rejected.

Responsive NavMenu switches at a strict fractional border-box breakpoint (width < breakpoint), matching Vue; a zero-width hidden host is not measured. Moving back to desktop preserves the content's original sibling position. When the breakpoint retires an open drawer, focus returns to the first enabled desktop entry if navigation still owns focus (including native dialog focus restoration to the retiring toggle). A new focus assigned elsewhere by the application is preserved. Modified clicks on native links remain browser navigation gestures and do not change the selected value or close the current menu. Inline close restores toggle focus only if the close is still current.

If an application synchronously changes selection during a Tabs DOM reaction, the most recent refresh owns tab and panel presentation and focus; superseded selection activations do not emit onChange. Tabs with a `.palm-ui-tabs-scroll` wrapper reveal the active tab when the selected value or viewport size changes, independently of whether an indicator is present. `revealHorizontalTarget` uses physical geometry and a relative horizontal scroll delta for both LTR and RTL, without scrolling ancestors or animating against the user's active layout. Native and framework adapters can share this utility through `@palmui/navigation` or `@palmui/navigation/indicator`.

## Standalone Top Menu

[Top Menu](docs/top-menu.md) is a public CSS-only navigation component with a complete [HTML example](examples/top-menu.html). It uses native links, details disclosures and a consumer-owned search dialog, independently of NavMenu. Import `@palmui/navigation/top-menu.css` with the tokens and base CSS. Run `npm run test:styles:browser` to verify its rendered contract; CI runs both this stylesheet suite and the compiled Navigation suite.

## Browser coverage

After building the package, run `npm run test:browser:coverage` with Chromium installed. The runner independently discovers the entire configured compiled-JavaScript browser suite (the CSS-only Top Menu suite has its own rendered tests and is not included in V8 JavaScript coverage) and verifies that every discovered test has one passing final attempt with its own coverage attachment. Missing or extra identities, skips, expected failures, missing or reused captures, and failed runs prevent a coverage summary. Failed retry attempts are not merged; the summary records the number of retried tests. The `coverage/browser` artifact contains the discovery and execution manifests and the coverage report. Metrics describe served JavaScript, and V8 ranges are not semantic branch or mutation scores.

## Component guides

[tabs](https://github.com/palmui/palmui.github.io/blob/main/docs/components/tabs.md) · [pagination](https://github.com/palmui/palmui.github.io/blob/main/docs/components/pagination.md) · [tree view](https://github.com/palmui/palmui.github.io/blob/main/docs/components/tree-view.md) · [nav menu](https://github.com/palmui/palmui.github.io/blob/main/docs/components/nav-menu.md). [Vue adapter](https://github.com/palmui/vue/tree/main/packages/navigation). The gallery uses pinned dependencies; its examples are not a complete reference for every source revision.

MIT — [license](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md).
