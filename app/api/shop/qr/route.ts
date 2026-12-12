import { supabase } from '@/lib/supabase'
import { getSettings } from '@/lib/shop'

// PUBLIC — the shop's DuitNow QR image (uploaded by the owner in the Orders tab).
export const dynamic = 'force-dynamic'
export async function GET() {
  const { qr_path } = await getSettings()
  if (!qr_path) return new Response('No QR yet', { status: 404 })
  const { data, error } = await supabase.storage.from('shop').download(qr_path)
  if (error || !data) return new Response('No QR yet', { status: 404 })
  return new Response(data, { headers: { 'Content-Type': data.type || 'image/png', 'Cache-Control': 'public, max-age=60' } })
}
