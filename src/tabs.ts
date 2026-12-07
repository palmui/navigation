export interface NavigationItem { readonly value: string; readonly disabled?: boolean | undefined }
export function tabStop<T extends NavigationItem>(items: readonly T[], value: string): number {
  const selected = items.findIndex(item => item.value === value && !item.disabled)
  return selected >= 0 ? selected : items.findIndex(item => !item.disabled)
}
export function nextTab<T extends NavigationItem>(items: readonly T[], current: string, key: string, rtl = false): T | undefined {
  const enabled = items.filter(item => !item.disabled)
  if (!enabled.length) return undefined
  if (key === 'Home') return enabled[0]
  if (key === 'End') return enabled.at(-1)
  if (key !== 'ArrowLeft' && key !== 'ArrowRight') return undefined
  const direction = (key === 'ArrowRight' ? 1 : -1) * (rtl ? -1 : 1)
  const index = enabled.findIndex(item => item.value === current)
  return index < 0 ? enabled[direction > 0 ? 0 : enabled.length - 1] : enabled[(index + direction + enabled.length) % enabled.length]
}
