-- Orders page by delivery date + manual orders through Apple. Safe to re-run.

-- manual = null for online orders. For orders told to Apple:
--   { "by": "...", "payment": "paid" | "unpaid" | null, "total_given": true | false }
alter table shop_orders add column if not exists manual jsonb;
-- Handed over to the customer. With an unpaid status = delivered, payment still owed.
alter table shop_orders add column if not exists delivered_at timestamptz;

-- Saved delivery trips per date, so Google is only asked again when a day changes.
create table if not exists shop_routes (
  date       date primary key,
  key        text not null,
  plan       jsonb not null,
  updated_at timestamptz not null default now()
);
alter table shop_routes enable row level security;

-- Change what is in an open order: old boxes go back to stock, new ones come out.
-- The owner decides on manual orders, so stock may go below zero (= oversold; the
-- shop shows sold out). Returns false if the order is closed.
create or replace function shop_set_lines(p_id bigint, p_lines jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
declare o shop_orders; r record;
begin
  select * into o from shop_orders where id = p_id for update;
  if not found or o.status not in ('awaiting_payment', 'needs_review', 'checking') then return false; end if;
  for r in
    select id, sum(d)::int as diff from (
      select x->>'id' as id, (x->>'units')::int as d from jsonb_array_elements(p_lines) x
      union all
      select x->>'id', -(x->>'units')::int from jsonb_array_elements(o.items) x
    ) t group by id having sum(d) <> 0 order by id
  loop
    update shop_products
       set stock = stock - r.diff,
           in_stock = case when stock - r.diff <= 0 then false when r.diff < 0 and stock <= 0 then true else in_stock end,
           updated_at = now()
     where id = r.id and stock is not null;
  end loop;
  update shop_orders set items = p_lines where id = p_id;
  return true;
end $$;
revoke all on function shop_set_lines(bigint, jsonb) from public, anon, authenticated;
grant execute on function shop_set_lines(bigint, jsonb) to service_role;

-- Refund-or-voucher offers to past customers (e.g. after a price cut), one per order.
--   offered → refunded (a Cash Out record is made) or voucher → used
create table if not exists shop_offers (
  id          bigint generated always as identity primary key,
  order_id    bigint not null unique references shop_orders(id) on delete cascade,
  reason      text not null default '',
  refund      numeric not null check (refund > 0),
  voucher     numeric not null check (voucher > 0),
  status      text not null default 'offered' check (status in ('offered', 'refunded', 'voucher', 'used')),
  cash_out_id bigint,
  decided_at  timestamptz,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
alter table shop_offers enable row level security;
