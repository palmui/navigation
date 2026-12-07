export interface MenuLink { kind?: 'link' | undefined; value: string; href?: string | undefined; disabled?: boolean | undefined }
export type MenuEntry = MenuLink | { kind: 'heading'; label: string } | { kind: 'separator' }
export interface MenuItem extends MenuLink { panel?: { groups: readonly { items: readonly MenuEntry[] }[]; featured?: MenuLink | undefined } | undefined }
function isLink(entry: MenuEntry): entry is MenuLink { return entry.kind !== 'heading' && entry.kind !== 'separator' }
export function effectiveMenuValue(items: readonly MenuItem[], currentPath: string | undefined, active: string | null): string | null {
  if (!currentPath) return active
  for (const item of items) {
    if (item.href === currentPath) return item.value
    for (const group of item.panel?.groups ?? []) for (const link of group.items) if (isLink(link) && link.href === currentPath) return link.value
    if (item.panel?.featured?.href === currentPath) return item.panel.featured.value
  }
  return null
}
export function activeMenuRoot<T extends MenuItem>(items: readonly T[], value: string | null): T | undefined {
  return items.find(item => item.value === value || item.panel?.featured?.value === value || item.panel?.groups.some(group => group.items.some(link => isLink(link) && link.value === value)))
}
export function openMenuItem<T extends MenuItem>(items: readonly T[], value: string | null): T | undefined {
  return items.find(item => item.value === value && !item.disabled && item.panel)
}
