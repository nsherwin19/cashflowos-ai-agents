import { loadBriefData, renderBrief, jarvisNarrative } from '@/lib/brief'

// DEV-ONLY: render today's brief from the real database WITHOUT sending anything
// and without writing brief_log. 404 outside `next dev`; also needs the cron Bearer.
// curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron-daily/preview

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  if (process.env.NODE_ENV !== 'development') return new Response('not found', { status: 404 })
  const secret = process.env.CRON_SECRET?.trim()
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return new Response('forbidden', { status: 401 })
  const data = await loadBriefData()
  const narrative = new URL(req.url).searchParams.get('narrative') === '1' ? await jarvisNarrative(data) : null
  const owner = renderBrief(data, { audience: 'owner', name: 'Yuan', narrative })
  const team = renderBrief(data, { audience: 'team', name: 'Mei' })
  return Response.json({ owner, team, counts: {
    deliveries: data.deliveries.length, checks: data.checks.length, unpaid: data.unpaid.length,
    leads: data.leads.length, suggestions: data.suggestions.length, approvals: data.approvals.length,
  } })
}
