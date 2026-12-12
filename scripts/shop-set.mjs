// Dev helper: node scripts/shop-set.mjs <product-id> <json-patch>
import { createClient } from '@supabase/supabase-js'
import fs from 'node:fs'
const env = Object.fromEntries(fs.readFileSync('.env','utf8').split(/\r?\n/).filter(l=>l.includes('=')&&!l.startsWith('#')).map(l=>{const i=l.indexOf('=');return [l.slice(0,i).trim(), l.slice(i+1).trim().replace(/^"|"$/g,'')]}))
const sb = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const [id, patch] = process.argv.slice(2)
const r = await sb.from('shop_products').update(JSON.parse(patch)).eq('id', id).select('id,in_stock,stock,price')
console.log(r.error?.message || JSON.stringify(r.data))
