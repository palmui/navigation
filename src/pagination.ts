export type PageItem = number | 'start-gap' | 'end-gap'
export function pageCount(total: number): number {
  return Number.isFinite(total) ? Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, Math.trunc(total))) : 0
}
export function clampPage(value: number, total: number): number {
  const count = pageCount(total)
  return count === 0 ? 0 : Math.max(1, Math.min(count, Number.isFinite(value) ? Math.trunc(value) : 1))
}
export function paginationItems(total: number, value: number): PageItem[] {
  const last = pageCount(total)
  const current = clampPage(value, last)
  if (last <= 7) return Array.from({ length: last }, (_, index) => index + 1)
  if (current <= 4) return [1, 2, 3, 4, 5, 'end-gap', last]
  if (current >= last - 3) return [1, 'start-gap', last - 4, last - 3, last - 2, last - 1, last]
  return [1, 'start-gap', current - 1, current, current + 1, 'end-gap', last]
}
export function pageKey(key: string, value: number, total: number, rtl = false): number | undefined {
  const count = pageCount(total)
  if (!count) return undefined
  const page = clampPage(value, count)
  const step = rtl ? -1 : 1
  switch (key) {
    case 'Home': return 1
    case 'End': return count
    case 'ArrowLeft': return clampPage(page - step, count)
    case 'ArrowRight': return clampPage(page + step, count)
    default: return undefined
  }
}
