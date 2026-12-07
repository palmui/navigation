export interface IndicatorRect {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}
/** Measure an indicator target in the track's local CSS pixel coordinates. */
export function measureIndicatorRect(track: HTMLElement, target: HTMLElement): IndicatorRect | null {
  if (!track.isConnected || !target.isConnected || !track.contains(target)) return null
  const parent = track.getBoundingClientRect(), selected = target.getBoundingClientRect()
  if (parent.width <= 0 || parent.height <= 0 || selected.width <= 0 || selected.height <= 0) return null
  const scaleX = parent.width / (track.offsetWidth || parent.width)
  const scaleY = parent.height / (track.offsetHeight || parent.height)
  return {
    x: (selected.left - parent.left) / scaleX - track.clientLeft + track.scrollLeft,
    y: (selected.top - parent.top) / scaleY - track.clientTop + track.scrollTop,
    width: selected.width / scaleX,
    height: selected.height / scaleY,
  }
}

/** Reveal a target inside one horizontal viewport without scrolling its ancestors.
 * Physical rectangles and a relative scroll delta support both LTR and RTL,
 * including the negative scrollLeft used by RTL browsers.
 */
export function revealHorizontalTarget(viewport: HTMLElement, target: HTMLElement): void {
  if (!viewport.isConnected || !target.isConnected || !viewport.contains(target) || viewport.clientWidth <= 0 || viewport.scrollWidth <= viewport.clientWidth) return
  const outer = viewport.getBoundingClientRect(), item = target.getBoundingClientRect()
  if (outer.width <= 0 || item.width <= 0 || item.height <= 0) return
  const scale = outer.width / (viewport.offsetWidth || outer.width)
  const left = outer.left + viewport.clientLeft * scale
  const right = left + viewport.clientWidth * scale
  const before = item.left - left, after = item.right - right
  // Nearest edge: an oversized target already spanning the viewport need not move.
  if (before < 0 && after > 0) return
  const oversized = item.width > right - left
  const delta = before < 0 ? (oversized ? after : before) : after > 0 ? (oversized ? before : after) : 0
  if (Math.abs(delta) > .25 * scale) viewport.scrollTo({ left: viewport.scrollLeft + delta / scale, behavior: 'instant' })
}
