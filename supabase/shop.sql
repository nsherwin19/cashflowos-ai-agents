-- ============================================================
-- YUAN SHOP — online orders with live stock + DuitNow QR receipts.
-- Run once in Supabase (SQL editor). Safe to re-run.
-- Only the server (service_role) touches these tables; RLS is on with no
-- policies, so the public anon key can read/write nothing.
-- ============================================================

create table if not exists shop_products (
  id          text primary key,              -- short slug, e.g. 'royale'
  name        text not null,
  description text not null default '',
  image_url   text,
  emoji       text not null default '🍈',
  unit        text not null default 'kg',     -- shown next to the price
  sort        int  not null default 0,
  active      boolean not null default true,  -- false = hidden from the page
  in_stock    boolean not null default true,  -- false = shown as Sold out
  stock       int,                            -- units left; null = no count kept
  price       numeric not null,               -- price of ONE unit
  variants    jsonb,                          -- [{key,label,price,units}] (optional)
  tiers       jsonb,                          -- bulk totals: [qty1, qty2, ...] (optional)
  max_qty     int not null default 10,
  updated_at  timestamptz not null default now()
);

create table if not exists shop_settings (
  key   text primary key,
  value jsonb
);

create table if not exists shop_orders (
  id             bigserial primary key,
  code           text unique not null,        -- YUAN-7Q4K, the payment reference
  token          text not null,               -- secret so only the buyer can upload
  created_at     timestamptz not null default now(),
  name           text not null,
  phone          text not null,
  address        text,
  delivery       text,
  note           text,
  items          jsonb not null,              -- [{id,name,variant,qty,units,line_total}]
  total          numeric not null,
  status         text not null default 'awaiting_payment',
  -- awaiting_payment → checking → paid (booked) / needs_review → paid / rejected
  -- also: cancelled, delivered
  receipt_path   text,
  receipt_sha256 text,
  ai_check       jsonb,
  customer_id    bigint,
  cash_in_id     bigint,
  paid_at        timestamptz,
  decided_by     text
);
create unique index if not exists shop_orders_receipt_once
  on shop_orders (receipt_sha256) where receipt_sha256 is not null;
create index if not exists shop_orders_created on shop_orders (created_at desc);

alter table shop_products enable row level security;
alter table shop_settings enable row level security;
alter table shop_orders   enable row level security;

-- Place an order atomically: take the stock for every line, then insert the
-- order. If any line can't be filled, NOTHING changes (the whole call rolls back).
create or replace function shop_place_order(p_order jsonb, p_lines jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  ln jsonb; n int; new_id bigint;
begin
  if coalesce((select (value)::text from shop_settings where key = 'orders_open'), 'true') = 'false' then
    return jsonb_build_object('ok', false, 'error', 'closed');
  end if;
  for ln in select * from jsonb_array_elements(p_lines) loop
    update shop_products
       set stock = case when stock is null then null else stock - (ln->>'units')::int end,
           in_stock = case when stock is not null and stock - (ln->>'units')::int <= 0 then false else in_stock end,
           updated_at = now()
     where id = ln->>'id' and active and in_stock
       and (stock is null or stock >= (ln->>'units')::int);
    get diagnostics n = row_count;
    if n = 0 then
      raise exception 'SOLD_OUT:%', ln->>'id';
    end if;
  end loop;
  insert into shop_orders (code, token, name, phone, address, delivery, note, items, total)
  values (p_order->>'code', p_order->>'token', p_order->>'name', p_order->>'phone',
          p_order->>'address', p_order->>'delivery', p_order->>'note',
          p_lines, (p_order->>'total')::numeric)
  returning id into new_id;
  return jsonb_build_object('ok', true, 'id', new_id);
exception when others then
  if sqlerrm like 'SOLD_OUT:%' then
    return jsonb_build_object('ok', false, 'error', 'sold_out', 'product', split_part(sqlerrm, ':', 2));
  end if;
  raise;
end $$;

-- Give an order's stock back (rejected / cancelled). Runs once per order.
create or replace function shop_release_order(p_id bigint, p_status text)
returns boolean language plpgsql security definer set search_path = public as $$
declare o shop_orders; ln jsonb;
begin
  select * into o from shop_orders where id = p_id for update;
  if not found or o.status in ('rejected', 'cancelled') then return false; end if;
  for ln in select * from jsonb_array_elements(o.items) loop
    update shop_products
       set stock = case when stock is null then null else stock + (ln->>'units')::int end,
           in_stock = case when stock is not null then true else in_stock end,
           updated_at = now()
     where id = ln->>'id';
  end loop;
  update shop_orders set status = p_status where id = p_id;
  return true;
end $$;

revoke all on function shop_place_order(jsonb, jsonb) from public, anon, authenticated;
revoke all on function shop_release_order(bigint, text) from public, anon, authenticated;

-- Starting menu (from the Duryuan Order Form 2024). Re-running won't overwrite edits.
insert into shop_products (id, name, description, image_url, emoji, unit, sort, price, variants, tiers, max_qty) values
 ('royale', 'The Royale', '1kg ± of fresh durian flesh, picked from Yuan''s private orchard daily. Harvested and delivered the same day!',
  'https://www.jotform.com/uploads/contactusyuan/form_files/random_posting_d01v01_5_05_b170323d9779f5441ce5d736a62562c1.jpg?nc=1',
  '👑', 'box', 1, 138,
  '[{"key":"royale","label":"The Royale","price":138,"units":1},
    {"key":"twin","label":"Royale Twin Pack (2 boxes)","price":250,"units":2},
    {"key":"treatment","label":"Royale Treatment (Royale + Passionfruit + Honey)","price":168,"units":1},
    {"key":"double-treatment","label":"Double Royale Treatment","price":300,"units":2},
    {"key":"plus-passion","label":"Royale + 1 bag Passionfruit","price":160,"units":1},
    {"key":"plus-honey","label":"Royale + 1 bottle Honey","price":150,"units":1}]'::jsonb,
  null, 10),
 ('taster', 'The Taster', '500g ± of fresh durian flesh, picked from Yuan''s private orchard daily.',
  'https://www.jotform.com/uploads/contactusyuan/form_files/random_postingb_d01v01_4_04_copy_7a5bac3595cb5e2d7a16a083e45afdc0.jpg?nc=1',
  '🍈', 'box', 2, 78, null, '[78,150,228,300,350,420,490,560,630,680]'::jsonb, 10),
 ('passionfruit', 'Golden Passionfruit', '1kg ± of Yuan''s signature Golden Passionfruit.',
  'https://www.jotform.com/uploads/contactusyuan/form_files/36d8e94b_61a3_495a_b54f_cf9610f2023b_0a23e5c364701cf19689ec5aec52ebe6.jpg?nc=1',
  '💛', 'kg', 3, 25, null, '[25,48,66,88,100,120,140,160,180]'::jsonb, 10),
 ('honey', 'Buzzy Honey', '150ml of Golden Passionfruit and homegrown lemon infused with wild honey. Best with your durian feast!',
  'https://www.jotform.com/uploads/contactusyuan/form_files/img_3913_84f4ff8bc1a7e90c5bedef7608d5cfae.jpg?nc=1',
  '🍯', 'bottle', 4, 15, null, null, 10),
 ('mangosteen', 'Mangosteen', 'Fresh, daily-harvested mangosteen from Yuan''s orchard (1kg ±).',
  'https://www.jotform.com/uploads/contactusyuan/form_files/IMG_4841.jpg?nc=1',
  '💜', 'kg', 5, 12, null, null, 10),
 ('pulasan', 'Pulasan', 'Fresh, daily-harvested pulasan from Yuan''s orchard (1kg ±).',
  'https://www.jotform.com/uploads/contactusyuan/form_files/B12D5541-7F45-46F5-8F44-15B57F016497.jpeg?nc=1',
  '❤️', 'kg', 6, 15, null, null, 10),
 ('rambutan', 'Rambutan', 'Fresh, daily-harvested rambutan from Yuan''s orchard (1kg).',
  'https://www.jotform.com/uploads/contactusyuan/form_files/A4A62673-7A36-446F-8BAD-A96626351652.jpeg?nc=1',
  '🔴', 'kg', 7, 10, null, null, 10)
on conflict (id) do nothing;

insert into shop_settings (key, value) values
 ('orders_open', 'true'::jsonb),
 ('payee_name', '""'::jsonb),
 ('announcement', '"Durian season is here! Organic harvest, limited quantities — we deliver the soonest available."'::jsonb),
 ('delivery_slots', '["Whenever! Just feed me!", "Tuesdays 6pm – 8pm", "Thursdays 6pm – 8pm", "Fridays 5pm – 8pm", "Self pickup (Cheras)"]'::jsonb)
on conflict (key) do nothing;
