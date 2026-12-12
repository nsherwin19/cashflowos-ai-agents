// Create (or re-invite) the OWNER account and print a one-time set-password link.
// The owner opens the link and chooses their own password — it is never typed here.
//
//   npm run owner:invite -- <username> "<Display Name>" [base-url]
//   e.g. npm run owner:invite -- sherwin "Sherwin" https://your-app.vercel.app
//
// Use it for the very first login, or if the owner ever gets locked out.
import { randomBytes, createHash } from 'node:crypto'

const [username = '', display = '', base = 'http://localhost:3000'] = process.argv.slice(2)
if (!/^[a-z0-9._-]{3,30}$/.test(username) || !display) {
  console.error('Usage: npm run owner:invite -- <username> "<Display Name>" [base-url]\n(username: 3-30 lowercase letters, numbers, . _ -)')
  process.exit(1)
}

const url = (process.env.SUPABASE_URL ?? '').trim().replace(/\/+$/, '').replace(/\/rest\/v\d+$/i, '')
const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim()
if (!url || !key) { console.error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing in .env'); process.exit(1) }
const h = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }

const token = randomBytes(24).toString('base64url')
const fields = {
  username,
  display_name: display,
  role: 'owner',
  active: true,
  setup_token_hash: createHash('sha256').update(token).digest('hex'),
  setup_expires_at: new Date(Date.now() + 72 * 3600_000).toISOString(),
}

const found = await (await fetch(`${url}/rest/v1/app_users?username=eq.${username}&select=id`, { headers: h })).json()
const res = found.length
  ? await fetch(`${url}/rest/v1/app_users?id=eq.${found[0].id}`, { method: 'PATCH', headers: h, body: JSON.stringify(fields) })
  : await fetch(`${url}/rest/v1/app_users`, { method: 'POST', headers: h, body: JSON.stringify(fields) })
if (!res.ok) { console.error('Failed:', res.status, await res.text()); process.exit(1) }

console.log(`\n✅ Owner account "${username}" ready (${found.length ? 'new link issued' : 'created'}).`)
console.log(`Open this link within 72 hours to choose your password:\n\n  ${base.replace(/\/+$/, '')}/setup?token=${token}\n`)
