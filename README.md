# @palmui/navigation

Framework-independent navigation algorithms for tabs, pagination, tree view and navigation menus. Breadcrumb and primitive styles remain in @palmui/styles. Import `@palmui/navigation/styles.css` after Palm tokens and primitive styles, or select individual CSS exports. The CSS is migrated unchanged from the public gallery (including legacy top-menu). Native bindings now support existing tab markup and generated pagination and static tree markup. Async tree loading, virtualization, and Vue slot rendering remain adapter responsibilities.

```ts
import { paginationItems, nextTab, visibleTreeRows } from '@palmui/navigation'
const pages = paginationItems(20, 10)
```

Run `npm test`. Source: palmui/palmui.github.io@cba3db0224656edaecef0737e84bd1f5fa418e2e.

## Native navigation

- `mountTabs(root, tablist, [{value,tab,panel}], options)`: existing tab buttons and panels must have unique IDs. Supports selection, keyboard navigation, focus restoration and an optional Palm indicator.
- `mountPagination(root, {total,page,hrefForPage,onChange})`: owns generated pagination controls. Links use native navigation; update the page from routing state. Button mode supports keyboard navigation.
- `mountTreeView(root, {nodes,selectionMode,expanded,onActivate})`: static tree data, expansion, filtering and single/multiple/check selection. Dynamic loading, virtualization and custom icon/row rendering are not part of this binding.

Programmatic setters are silent. Destroy releases event listeners and observers; pagination and tree remove their generated children. Use the existing Palm CSS classes and accessible labels. Run `npm test` and `npm run test:browser`.
