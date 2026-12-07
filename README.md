# @palmui/navigation

Framework-independent navigation algorithms for tabs, pagination, tree view and navigation menus. Breadcrumb and primitive styles remain in @palmui/styles. Import `@palmui/navigation/styles.css` after Palm tokens and primitive styles, or select individual CSS exports. The CSS is migrated unchanged from the public gallery (including legacy top-menu). Rendering, browser focus/animation and async tree loading remain adapter responsibilities in this first extraction.

```ts
import { paginationItems, nextTab, visibleTreeRows } from '@palmui/navigation'
const pages = paginationItems(20, 10)
```

Run `npm test`. Source: palmui/palmui.github.io@cba3db0224656edaecef0737e84bd1f5fa418e2e.
