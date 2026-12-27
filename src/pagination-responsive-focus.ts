import { activeElementInTree, canRestoreFocus } from '@palmui/core'

type Scope = { readonly tree: Document | ShadowRoot; readonly boundary: Element }
type Owner = { readonly target: HTMLElement; readonly list: HTMLElement; readonly scopes: readonly Scope[] }

/** Recover a focused numbered page hidden by the responsive arrow layout.
 * The renderer supplies its ordinary focus fallback. No layout or model
 * changes are owned here; observation lives only while a number owns focus.
 */
export function observePaginationResponsiveFocus(root: HTMLElement, focusFallback: () => void): () => void {
  const ownerView = root.ownerDocument.defaultView
  if (!ownerView) return () => {}
  const view = ownerView
  let owner: Owner | undefined
  let observer: ResizeObserver | undefined
  let frame: number | undefined
  let reacquireFrame: number | undefined
  let stopIntent: (() => void) | undefined
  let destroyed = false

  function scopesForRoot(): Scope[] {
    const scopes: Scope[] = []
    let boundary: Element = root
    for (;;) {
      const tree = boundary.getRootNode() as Document | ShadowRoot
      scopes.push({ tree, boundary })
      if (!('host' in tree)) return scopes
      boundary = tree.host
    }
  }

  function clear() {
    owner = undefined
    observer?.disconnect()
    observer = undefined
    if (frame !== undefined) view.cancelAnimationFrame(frame)
    frame = undefined
    if (reacquireFrame !== undefined) view.cancelAnimationFrame(reacquireFrame)
    reacquireFrame = undefined
    stopIntent?.()
    stopIntent = undefined
  }

  function ownedPage(element: Element | null): HTMLElement | null {
    if (!(element instanceof view.HTMLElement) ||
        !element.matches('.palm-ui-pagination__page') ||
        element.closest('.palm-ui-pagination') !== root ||
        element.matches(':disabled')) return null
    return element
  }

  function isResponsiveHidden(previous: Owner): boolean {
    const { target, list, scopes } = previous
    return root.isConnected && root.dataset.arrows === 'true' &&
      root.dataset.variant === 'numbered' &&
      root.contains(target) && list.contains(target) &&
      target.closest('.palm-ui-pagination') === root && !target.matches(':disabled') &&
      scopes.every(({ tree, boundary }) =>
        boundary.getRootNode() === tree && !boundary.closest('[hidden],[inert]')) &&
      !!root.getClientRects().length && view.getComputedStyle(root).visibility === 'visible' &&
      view.getComputedStyle(list).display === 'none' && !target.getClientRects().length
  }

  function scheduleRecovery(previous: Owner) {
    if (frame !== undefined) return
    frame = view.requestAnimationFrame(() => {
      frame = undefined
      if (destroyed || owner !== previous) return
      if (isResponsiveHidden(previous) && canRestoreFocus(root, previous.target)) {
        clear()
        focusFallback()
      } else if (activeElementInTree(root) !== previous.target ||
          !previous.target.getClientRects().length || root.dataset.arrows !== 'true') clear()
    })
  }

  function checkVisibility(previous: Owner) {
    if (owner !== previous) return
    if (isResponsiveHidden(previous)) scheduleRecovery(previous)
    else if (!previous.target.isConnected || previous.target.matches(':disabled') ||
        activeElementInTree(root) !== previous.target) clear()
  }

  function trackFocus() {
    clear()
    if (destroyed || !root.isConnected || root.dataset.arrows !== 'true') return
    const target = ownedPage(activeElementInTree(root))
    const list = target?.closest<HTMLElement>('.palm-ui-pagination__pages')
    if (!target || !list || !target.getClientRects().length) return

    const previous: Owner = { target, list, scopes: scopesForRoot() }
    owner = previous
    // A real focus transfer (even if it subsequently blurs) wins over a
    // deferred handoff. Inspect each owning tree as closed roots retarget
    // events at their host when viewed from outside.
    const removers: (() => void)[] = []
    for (const { tree, boundary } of previous.scopes) {
      const focus = () => {
        if (owner === previous && activeElementInTree(root) !== target) clear()
      }
      const pointer = (event: Event) => {
        if (owner !== previous || event.composedPath().includes(boundary)) return
        // An outside pointer action wins even if its handler changes layout
        // before the default focus action. If it does not move focus (e.g.
        // preventDefault), resume observing the same visible page next frame.
        clear()
        reacquireFrame = view.requestAnimationFrame(() => {
          reacquireFrame = undefined
          if (!destroyed && !owner && activeElementInTree(root) === target &&
              target.getClientRects().length) trackFocus()
        })
      }
      const key = (event: Event) => {
        if (owner === previous && (event as KeyboardEvent).key === 'Tab' &&
            isResponsiveHidden(previous)) clear()
      }
      tree.addEventListener('focusin', focus, true)
      tree.addEventListener('pointerdown', pointer, true)
      tree.addEventListener('keydown', key, true)
      removers.push(() => {
        tree.removeEventListener('focusin', focus, true)
        tree.removeEventListener('pointerdown', pointer, true)
        tree.removeEventListener('keydown', key, true)
      })
    }
    stopIntent = () => { for (const remove of removers) remove() }
    if (view.ResizeObserver) {
      observer = new view.ResizeObserver(() => checkVisibility(previous))
      observer.observe(list)
    }
  }

  function focusOut(event: FocusEvent) {
    const previous = owner
    if (!previous || event.target !== previous.target) return
    // Normal blur/Tab/explicit focus transfer must not be recovered. CSS
    // display:none can retire focus before ResizeObserver delivery.
    if (event.relatedTarget !== null || !isResponsiveHidden(previous)) clear()
    else scheduleRecovery(previous)
  }

  root.addEventListener('focusin', trackFocus)
  root.addEventListener('focusout', focusOut)
  trackFocus()
  return () => {
    if (destroyed) return
    destroyed = true
    root.removeEventListener('focusin', trackFocus)
    root.removeEventListener('focusout', focusOut)
    clear()
  }
}
