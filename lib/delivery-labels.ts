import 'server-only'
import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib'
import { supabase } from './supabase'
import { routeFor } from './delivery-plan'
import { dayLabel } from './shop-dates'
import { itemLines, OPEN_STATUSES, shortAddress } from './order-info'

// ============================================================
// Labels to cut out and stick on the bags: every order of one delivery day,
// 8 boxes on an A4 page (2 across, 4 down), in driving order.
// ============================================================

export type Label = { name: string; phone: string; address: string; items: string[] }

export async function labelsFor(date: string): Promise<Label[]> {
  const { data } = await supabase.from('shop_orders').select('id,name,phone,address,items')
    .in('status', [...OPEN_STATUSES, 'delivered']).like('delivery', `${date}%`).order('id')
  const route = await routeFor(date).catch(() => null)
  const order = new Map((route?.trips ?? []).flatMap(t => t.stops).map((s, i) => [s.id, i]))
  return (data ?? []).sort((a, b) => (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999))
    .map(o => ({ name: o.name || '', phone: localPhone(o.phone), address: shortAddress(o.address), items: itemLines(o.items) }))
}

// 60123456789 → 012-345 6789
function localPhone(p: string | null): string {
  const d = String(p || '').replace(/\D/g, '').replace(/^60/, '0')
  if (!/^0\d{8,10}$/.test(d)) return String(p || '')
  return `${d.slice(0, 3)}-${d.slice(3, -4)} ${d.slice(-4)}`
}

const A4 = { w: 595.28, h: 841.89 }, COLS = 2, ROWS = 4, EDGE = 24, GAP = 12, PAD = 14
const INK = rgb(0.1, 0.1, 0.18), GREY = rgb(0.42, 0.42, 0.5)
// The built-in PDF fonts only have Latin letters.
const safe = (s: string) => s.replace(/[^\x20-\x7E\xA0-\xFF–—‘’“”]/g, '').replace(/\s+/g, ' ').trim()

// Largest size at which the text fits the width in the given number of lines.
function fit(text: string, font: PDFFont, width: number, max: number, min: number, maxLines: number): { size: number; lines: string[] } {
  const t = safe(text)
  for (let size = max; ; size -= 0.5) {
    const lines: string[] = []
    let line = ''
    for (const w of t.split(' ')) {
      const next = line ? `${line} ${w}` : w
      if (line && font.widthOfTextAtSize(next, size) > width) { lines.push(line); line = w } else line = next
    }
    if (line) lines.push(line)
    if (lines.length <= maxLines && lines.every(l => font.widthOfTextAtSize(l, size) <= width)) return { size, lines }
    if (size <= min) { // still too long: cut it, never let it run out of the box
      const cut = lines.slice(0, maxLines).map(l => { while (l && font.widthOfTextAtSize(l, size) > width) l = l.slice(0, -1); return l })
      return { size, lines: cut }
    }
  }
}

export async function renderLabels(date: string, labels: Label[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  pdf.setTitle(`Delivery labels ${dayLabel(date)}`)
  const reg = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const w = (A4.w - EDGE * 2 - GAP * (COLS - 1)) / COLS, h = (A4.h - EDGE * 2 - GAP * (ROWS - 1)) / ROWS
  const inner = w - PAD * 2
  for (let i = 0; i < labels.length; i += COLS * ROWS) {
    const page = pdf.addPage([A4.w, A4.h])
    labels.slice(i, i + COLS * ROWS).forEach((l, k) => {
      const x = EDGE + (k % COLS) * (w + GAP), top = A4.h - EDGE - Math.floor(k / COLS) * (h + GAP)
      page.drawRectangle({ x, y: top - h, width: w, height: h, borderColor: INK, borderWidth: 1.2 })
      let y = top - PAD
      const put = (f: { size: number; lines: string[] }, font: PDFFont, color = INK) => {
        for (const s of f.lines) { y -= f.size; page.drawText(s, { x: x + PAD, y, size: f.size, font, color }); y -= f.size * 0.22 }
      }
      put(fit(l.name || 'No name', bold, inner, 23, 12, 2), bold)
      y -= 4
      put(fit(l.phone || 'No phone number', reg, inner, 19, 10, 1), reg, l.phone ? INK : GREY)
      y -= 3
      put(fit(l.address || 'No address yet', reg, inner, 17, 9, 2), reg, l.address ? INK : GREY)
      y -= 7
      page.drawLine({ start: { x: x + PAD, y }, end: { x: x + w - PAD, y }, thickness: 0.7, color: GREY })
      y -= 5
      // Orders: one line each, or run together when there are many.
      const room = y - (top - h) - 8
      const size = Math.min(23, Math.floor(room / (l.items.length || 1) / 1.22))
      if (size >= 12 && l.items.every(s => bold.widthOfTextAtSize(safe(s), 12) <= inner)) for (const s of l.items) put(fit(s, bold, inner, size, 12, 1), bold)
      else {
        const text = l.items.join(', ')
        let f = fit(text, bold, inner, 14, 7, 99)
        for (let size = 14; size >= 7; size -= 0.5) { f = fit(text, bold, inner, size, size, 99); if (f.lines.length * size * 1.22 <= room) break }
        put(f, bold)
      }
    })
  }
  return pdf.save()
}
