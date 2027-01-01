// Who can see what. Shared by the proxy (door), the server pages and the nav.
// Pure data + functions only (no secrets), so it is safe anywhere.
//
// Roles:   owner → everything, including Admin.
//          staff → Customers, Tasks, Vault by default; never Admin.
// Tweaks:  per person, the owner can ADD tabs (extra_tabs) or TAKE AWAY tabs
//          (removed_tabs) on top of the staff role. 'money' is a special switch
//          that shows RM figures (Owes column, Dashboard money).

export type TabKey =
  | 'dashboard' | 'orders' | 'expenses' | 'shop' | 'cash-in' | 'cash-out' | 'leads' | 'customers' | 'prices'
  | 'content' | 'tasks' | 'approvals' | 'employees' | 'vault' | 'admin'

export type Tab = { key: TabKey; href: string; label: string; ico: string; group: string }

export const TABS: Tab[] = [
  { key: 'dashboard', href: '/', label: 'Dashboard', ico: '🏠', group: 'Overview' },
  // The public online shop (customers order here). proxy.ts lets /order through
  // without a login, so this link is just a shortcut — it never locks the shop.
  { key: 'shop', href: '/order', label: 'Online shop', ico: '🛍️', group: 'Shop' },
  { key: 'orders', href: '/orders', label: 'Orders', ico: '🛒', group: 'Shop' },
  // What this season costs: packaging, delivery, others (screenshots welcome).
  { key: 'expenses', href: '/expenses', label: 'Expenses', ico: '📦', group: 'Shop' },
  { key: 'cash-in', href: '/cash-in', label: 'Cash In', ico: '💰', group: 'Money' },
  { key: 'cash-out', href: '/cash-out', label: 'Cash Out', ico: '🧾', group: 'Money' },
  { key: 'leads', href: '/leads', label: 'Leads', ico: '🧲', group: 'Pipeline' },
  { key: 'customers', href: '/customers', label: 'Customers', ico: '👥', group: 'Pipeline' },
  { key: 'prices', href: '/prices', label: 'Season prices', ico: '🏷️', group: 'Pipeline' },
  { key: 'content', href: '/content', label: 'Content', ico: '📣', group: 'Work' },
  { key: 'tasks', href: '/tasks', label: 'Tasks', ico: '✅', group: 'Work' },
  { key: 'approvals', href: '/approvals', label: 'Approvals', ico: '🙋', group: 'Robot' },
  { key: 'employees', href: '/employees', label: 'AI Employees', ico: '🤖', group: 'Robot' },
  { key: 'vault', href: '/vault', label: 'Vault', ico: '🗄️', group: 'Robot' },
  { key: 'admin', href: '/admin', label: 'Admin', ico: '🔐', group: 'Admin' },
]

export type Role = 'owner' | 'staff'
export type Access = { role: string; extra_tabs?: string[] | null; removed_tabs?: string[] | null }

// What the owner can switch on/off per staff member in the Admin tab.
export const GRANTABLE: { key: TabKey | 'money'; label: string }[] = [
  ...TABS.filter(t => t.key !== 'admin').map(t => ({ key: t.key, label: t.label })),
  { key: 'money', label: 'See money amounts (RM)' },
]

export const STAFF_DEFAULT: (TabKey | 'money')[] = ['customers', 'tasks', 'vault']

// Everything this person may use: tab keys + optionally 'money'.
export function accessSet(a: Access): Set<string> {
  if (a.role === 'owner') return new Set([...TABS.map(t => t.key), 'money'])
  const s = new Set<string>(STAFF_DEFAULT)
  for (const k of a.extra_tabs ?? []) s.add(k)
  for (const k of a.removed_tabs ?? []) s.delete(k)
  s.delete('admin') // Admin is owner-only, always
  return s
}

export const canSeeMoney = (a: Access) => accessSet(a).has('money')
export const canUse = (a: Access, key: TabKey) => accessSet(a).has(key)
export const visibleTabs = (a: Access) => { const s = accessSet(a); return TABS.filter(t => s.has(t.key)) }
export const homeHref = (a: Access) => visibleTabs(a)[0]?.href ?? '/login'

// Which tab a URL belongs to (null = no tab needed, just a login).
export function tabForPath(path: string): TabKey | null {
  if (path === '/' || path === '') return 'dashboard'
  if (path.startsWith('/api/vault')) return 'vault'
  if (path.startsWith('/api/expenses')) return 'expenses'
  const seg = path.split('/')[1]
  const t = TABS.find(x => x.href === '/' + seg)
  return t ? t.key : null
}

// Turn the owner's tick-boxes into the stored tweak lists (relative to the staff role).
export function tweaksFromChecked(checked: string[]): { extra_tabs: string[]; removed_tabs: string[] } {
  const want = new Set(checked.filter(k => k !== 'admin'))
  const base = new Set<string>(STAFF_DEFAULT)
  const keys = GRANTABLE.map(g => g.key as string)
  return {
    extra_tabs: keys.filter(k => want.has(k) && !base.has(k)),
    removed_tabs: keys.filter(k => !want.has(k) && base.has(k)),
  }
}
