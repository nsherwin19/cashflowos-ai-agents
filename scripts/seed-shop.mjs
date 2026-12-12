import { createClient } from '@supabase/supabase-js'
import fs from 'node:fs'
const env = Object.fromEntries(fs.readFileSync('.env','utf8').split(/\r?\n/).filter(l=>l.includes('=')&&!l.startsWith('#')).map(l=>{const i=l.indexOf('=');return [l.slice(0,i).trim(), l.slice(i+1).trim().replace(/^"|"$/g,'')]}))
const sb = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const products = [
 { id:'royale', name:'The Royale', description:"1kg ± of fresh durian flesh, picked from Yuan's private orchard daily. Harvested and delivered the same day!", image_url:'/fruit/shop/royale.jpg', emoji:'👑', unit:'box', sort:1, price:138,
   variants:[{key:'royale',label:'The Royale',price:138,units:1},{key:'twin',label:'Royale Twin Pack (2 boxes)',price:250,units:2},{key:'treatment',label:'Royale Treatment (Royale + Passionfruit + Honey)',price:168,units:1},{key:'double-treatment',label:'Double Royale Treatment',price:300,units:2},{key:'plus-passion',label:'Royale + 1 bag Passionfruit',price:160,units:1},{key:'plus-honey',label:'Royale + 1 bottle Honey',price:150,units:1}] },
 { id:'taster', name:'The Taster', description:"500g ± of fresh durian flesh, picked from Yuan's private orchard daily.", image_url:'/fruit/shop/taster.jpg', emoji:'🍈', unit:'box', sort:2, price:78, tiers:[78,150,228,300,350,420,490,560,630,680] },
 { id:'passionfruit', name:'Golden Passionfruit', description:"1kg ± of Yuan's signature Golden Passionfruit.", image_url:'/fruit/shop/passionfruit.jpg', emoji:'💛', unit:'kg', sort:3, price:25, tiers:[25,48,66,88,100,120,140,160,180] },
 { id:'honey', name:'Buzzy Honey', description:'150ml of Golden Passionfruit and homegrown lemon infused with wild honey. Best with your durian feast!', image_url:'/fruit/shop/honey.jpg', emoji:'🍯', unit:'bottle', sort:4, price:15 },
 { id:'mangosteen', name:'Mangosteen', description:"Fresh, daily-harvested mangosteen from Yuan's orchard (1kg ±).", image_url:'/fruit/shop/mangosteen.jpg', emoji:'💜', unit:'kg', sort:5, price:12 },
 { id:'pulasan', name:'Pulasan', description:"Fresh, daily-harvested pulasan from Yuan's orchard (1kg ±).", image_url:'/fruit/shop/pulasan.jpg', emoji:'❤️', unit:'kg', sort:6, price:15 },
 { id:'rambutan', name:'Rambutan', description:"Fresh, daily-harvested rambutan from Yuan's orchard (1kg).", image_url:'/fruit/shop/rambutan.jpg', emoji:'🔴', unit:'kg', sort:7, price:10 },
]
let r = await sb.from('shop_products').upsert(products, { onConflict:'id', ignoreDuplicates:true }).select('id'); console.log('products', r.error?.message || r.data.length)
r = await sb.from('shop_settings').upsert([
 { key:'orders_open', value:true }, { key:'payee_name', value:'' },
 { key:'announcement', value:'Durian season is here! Organic harvest, limited quantities — we deliver the soonest available.' },
 { key:'delivery_slots', value:['Whenever! Just feed me!','Tuesdays 6pm – 8pm','Thursdays 6pm – 8pm','Fridays 5pm – 8pm','Self pickup (Cheras)'] },
], { onConflict:'key', ignoreDuplicates:true }).select('key'); console.log('settings', r.error?.message || r.data.length)
const b = await sb.storage.createBucket('shop', { public:false, fileSizeLimit: 8*1024*1024 }); console.log('bucket', b.error?.message || 'created')
