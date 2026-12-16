// Which products use up a delivery day's box limit (the durian boxes).
// Client-safe: the order page uses it to grey out days a basket won't fit in.
export const BOX_IDS = ['royale', 'taster', 'musangking', 'blackthorn']

export function boxesOf(items: { id: string; qty: number }[]): number {
  return items.reduce((s, l) => s + (BOX_IDS.includes(l.id) ? Number(l.qty) || 0 : 0), 0)
}
