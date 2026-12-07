# @palmui/navigation

Framework-independent navigation algorithms for tabs, pagination, tree view and navigation menus. Breadcrumb and primitive styles remain in @palmui/styles. Import `@palmui/navigation/styles.css` after Palm tokens and primitive styles, or select individual CSS exports. The CSS is migrated unchanged from the public gallery (including legacy top-menu). Native bindings now support existing tab markup and generated pagination and tree markup with lazy loading. Virtualization is available in both adapters; Vue slot rendering remains a separate concern.

```ts
import { paginationItems, nextTab, visibleTreeRows } from '@palmui/navigation'
const pages = paginationItems(20, 10)
```

Run `npm test`. Source: palmui/palmui.github.io@cba3db0224656edaecef0737e84bd1f5fa418e2e.

## Native navigation

- `mountTabs(root, tablist, [{value,tab,panel}], options)`: existing tab buttons and panels must have unique IDs. Supports selection, keyboard navigation, focus restoration and an optional Palm indicator.
- `mountPagination(root, {total,page,hrefForPage,onChange})`: owns generated pagination controls. Links use native navigation; update the page from routing state. Button mode supports keyboard navigation.
- `mountTreeView(root, {nodes,selectionMode,expanded,onActivate})`: tree data, expansion, filtering and single/multiple/check selection. Optional `loadChildren(node, { signal })` loads branches with `hasChildren` once, validates global IDs, supports retries and aborts pending loads on destroy. Filtering searches loaded nodes only. Pass `virtual: { height: 320 }` to render a measured, overscanned window of variable-height rows; keyboard navigation still addresses the full visible tree. Custom icon/row rendering is not part of this binding.

Programmatic setters are silent. Destroy releases event listeners and observers; pagination and tree remove their generated children. Use the existing Palm CSS classes and accessible labels. Run `npm test` and `npm run test:browser`.

`mountNavMenu(root, [{value,trigger,panel?,content?}], options)` enhances existing website navigation. Each disclosure trigger is a button with its own identified panel and inner content. It shares popup geometry with @palmui/popover, supports pointer delays, keyboard focus, outside dismissal and an inline mode for responsive layouts. Use `data-nav-value` on selectable entries and `data-close-on-select="false"` to retain the panel. Native links are not intercepted. The application chooses when to call `setMode('inline')` and owns any mobile drawer, icons and custom animated indicator.

The generic `createTreeLoader` API can also be reused by framework adapters. Its async callbacks publish loading/loaded/error state; a rejected or invalid load is retryable, and successfully loaded children are cached for the binding lifetime.

The native virtual window retains the focused row, measures rendered heights with ResizeObserver and adjusts the scroll anchor when estimates are corrected. Optional estimatedRowHeight and overscan tune the window. Without ResizeObserver it uses the configured estimate.

## Responsive NavMenu

`mountResponsiveNavMenu({ root, desktopHost, content, toggle, inlineHost, drawer? }, entries, options)` extends the native menu with a container-width breakpoint (default 600px). `content` starts inside `desktopHost` and contains the existing menu entries and actions; the same subtree moves into `inlineHost` or `drawer.host` without cloning, preserving input values and node identity. Add `data-native-nav-host` to the desktop host and use the standard Palm toggle and inline host classes. The inline host and drawer require distinct IDs. Supply a closed Palm native dialog, its own panel and body as `drawer`, and import `@palmui/modal/styles.css` for drawer mode. The shared modal binding manages top-layer presentation, focus, Escape and scroll locks. Drawer mode is the default when a drawer is supplied; `mobileMode:'inline'` opts out. `setMobileOpen` is silent; user and native dismissal changes call `onMobileOpenChange`. Destroy restores the content to the desktop host, releases observers/listeners and closes the drawer. The responsive breakpoint force-closes the drawer without waiting for exit motion.

Native navigation supports `value`, `currentPath`, `setValue`, `setCurrentPath`, `activeValue` and `onValueChange`. Give panel entries `data-nav-value` and either a real href or `data-nav-href`; root triggers may supply `href` in their entry record. `currentPath` overrides the selection for active styling. `indicator` supports all four Palm variants; for shared pill/underline supply a `.palm-ui-nav-menu__indicator` inside the track (or pass the elements explicitly). `anchor`, `align` and `scrollBehavior` configure the shared positioner. Programmatic value setters are silent. `measureIndicatorRect` is shared by native tabs and menus and can be reused by adapters.

Tree traversal uses iterative DFS/post-order traversal, so deep loaded hierarchies do not consume the JavaScript call stack. Duplicate IDs and cycles encountered by the model are rejected; visible-row traversal checks the visible topology. Featured menu entries now participate in both current-path and active-root selection.

Native Tabs supports `animateContent` (default true) with the shared `createContentMotion` engine. Supply a content wrapper or use `.palm-ui-tabs__content`; the binding retains the actual panels and form state, honors reduced motion and animates the incoming content in logical direction. Panels have distinct IDs, inert/hidden state and keyboard access. Duplicate live mounts are rejected. Destroy cancels only animations owned by the binding.

Native Pagination supports `animated` (default true), shared rolling digits, previous/next SVG icons and stable keyed page controls. In compact/narrow containers the icon remains visible after the text is hidden. Native links retain their default navigation; use setPage after route changes. `labels.page` accepts a string or the legacy page-label callback, `labels.pageLabel` accepts a per-page callback and `labels.of` localizes the counter. `labels.status` customizes the persistent live region. Programmatic setters remain silent and native button/keyboard selection emits onChange.

TreeView accepts optional `searchInput` and `statusElement` outside the tree. The binding connects input filtering and ArrowDown focus entry, synchronizes programmatic queries, exposes `visibleCount`, and writes localized `emptyLabel` / `noResultsLabel` into the caller-owned live region. These bindings and original ARIA attributes are released on destroy. The status region is independent of the tree role. Duplicate live mounts are rejected.

TreeView and Pagination use the same Tabler Icons v3.51.0 outline paths as the Vue adapter, without a runtime icon dependency. See the included `THIRD_PARTY_NOTICES.md`.

Responsive NavMenu switches at a strict fractional border-box breakpoint (width < breakpoint), matching Vue; a zero-width hidden host is not measured. Moving back to desktop preserves the content's original sibling position. Modified clicks on native links remain browser navigation gestures and do not change the selected value or close the current menu. Inline close restores toggle focus only if the close is still current.

Tabs with a `.palm-ui-tabs-scroll` wrapper reveal the active tab when the selected value or viewport size changes, independently of whether an indicator is present. `revealHorizontalTarget` uses physical geometry and a relative horizontal scroll delta for both LTR and RTL, without scrolling ancestors or animating against the user's active layout. Native and framework adapters can share this utility through `@palmui/navigation` or `@palmui/navigation/indicator`.
