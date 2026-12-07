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
