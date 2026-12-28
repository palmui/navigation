# Top Menu — standalone CSS component

Top Menu is a public, framework-independent CSS component. It is not NavMenu
(`mountNavMenu`) and has no JavaScript binding or Vue adapter. It styles
consumer-owned HTML, including native disclosures and a native dialog. Import
the tokens and base CSS before the standalone stylesheet:

```ts
import '@palmui/tokens/palm.css'
import '@palmui/styles/base.css'
import '@palmui/navigation/top-menu.css'
```

The [complete running HTML example](../examples/top-menu.html) is the
canonical markup reference. Its small application script illustrates native
dialog and search wiring (including Ctrl/Meta+K and single-Escape dismissal from the search input); it is not a shipped navigation controller.
When integrating the example, use the public package imports above instead of
the source-relative CSS import used by the repository's example.

## Markup contract

| Class (under `.palm-ui-top-menu`) | Expected HTML and behavior |
| --- | --- |
| `__bar`, `__lead`, `__brand` | Responsive bar, leading group, native home link. `__brand-dot` is optional decoration. |
| `__search`, `__search-text`, `__shortcut` | Search-opening button, text and optional keyboard hint. Supply an accessible name even when its text is hidden. A shortcut hint is appropriate only if the application implements that shortcut. |
| `__actions`, `__link`, `__action` | Desktop navigation group, native links and controls. `__link--accent`, `__icon-button`, `__icon`, `__chevron`, `__separator` are optional presentation helpers. |
| `__dropdown` > `summary` + `__panel` | Native `details` disclosure. Its first child is a labeled `summary`; the panel contains groups and native links or buttons. `__group`, `__group-title`, `__item` style the contents. |
| `__mobile` > `summary` + `__mobile-panel` | Native `details` disclosure for the narrow layout. Give icon-only summary an accessible name. `__mobile-group`, `__mobile-group-title`, `__mobile-menu`, `__mobile-separator`, `__item` style contents. |
| `__search-dialog` | A closed native `dialog`, inside the component root, with an accessible name. The application opens it via `showModal()` and closes it via native dialog handling or an explicit close button. |
| `__search-line` > `input`, `__dismiss` | Labeled search input and dismissal control. Application owns query state and focus policy. |
| `__search-results`, `__search-result`, `__search-empty`, `__search-footer` | Results container with native links, optional empty and footer content. The application provides the results. `data-active="true"` is styling only; it does not implement focus or selection semantics. |

Put `aria-current="page"` on the actual current navigation link, and update it
when the route changes. Native `details[open]` controls disclosure visibility;
do not add ARIA menu roles to ordinary website-navigation links. The CSS does
not implement search, routing, shortcut handling, dismissal on external click,
state synchronization across desktop/mobile, or focus transfer when moving
between responsive layouts. Those are application decisions.

## Responsive layout

The root is an inline-size query container. Above 780px, desktop actions are
visible and the mobile disclosure is hidden. At 780px or below, mobile
disclosure replaces desktop actions. At 420px or below, search becomes an
icon-only button and bar height decreases from 70px to 60px. These thresholds
are container widths, not viewport widths. The mobile panel is bounded by both viewport and container width. Provide a constrained host and
appropriate link labels. The included browser fixture checks the example down
to 320px, not arbitrary content at unlimited lengths.

Use real semantic elements and the token-defined focus styles. In
forced-colors mode the bar, search trigger and panels use system-aware
borders. No JavaScript should be imported just to obtain the styles.

## Verification

Run `npm run test:styles:browser` after installing Chromium. The separate
Top Menu browser suite renders the canonical example and checks container
breakpoints, native disclosure and search dialog behavior, keyboard focus,
geometry, clipping and forced-colors. It does not import compiled Navigation
JavaScript and is not included in the JavaScript coverage inventory. CI runs
the two separate suites. For the compiled Navigation suite, run
`npm run test:browser`. The Gallery's NavMenu route is not evidence for the
separate Top Menu selectors.
