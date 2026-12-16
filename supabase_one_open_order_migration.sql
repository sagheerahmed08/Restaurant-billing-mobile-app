-- Digitize POS — one open order per table, enforced.
--
-- Run this in the Supabase SQL Editor. Safe to re-run.
--
-- Why: the app assumes a table has at most one open order and read it with
-- maybeSingle(), which answers a second row with "JSON object requested,
-- multiple (or no) rows returned". The table's screen then fails to load at
-- all -- staff cannot see the order, add to it, or settle it.
--
-- The duplicate comes from a race: two taps, two devices, or a retry, each
-- finding no open order and each inserting one. The app now tolerates a
-- duplicate and cleans up empty ones, but tolerating it is not the same as
-- preventing it. This index makes the second insert fail instead.

begin;

-- 1. Clear the duplicates that are already there ----------------------------
-- Keep the oldest open order per table (the one the kitchen has been cooking
-- against) and remove only the newer duplicates that hold no items. A
-- duplicate carrying items is left for a human: deleting someone's food
-- silently is worse than a spare row.

with ranked as (
  select o.id, o.table_id,
         row_number() over (partition by o.table_id order by o.created_at) as rn,
         (select count(*) from order_items oi where oi.order_id = o.id) as item_count
  from orders o
  where o.status = 'open' and o.table_id is not null
)
delete from orders
where id in (select id from ranked where rn > 1 and item_count = 0);

-- 2. Free the tables left sitting on an empty order -------------------------
-- "Occupied — ₹0.00" with nothing to settle: the last item was removed and the
-- order row stayed behind. Nothing is lost by deleting these; they hold no
-- items and took no payment.

delete from orders o
where o.status = 'open'
  and o.table_id is not null
  and not exists (select 1 from order_items oi where oi.order_id = o.id);

update restaurant_tables t
set status = 'free'
where t.status <> 'free'
  and not exists (
    select 1 from orders o where o.table_id = t.id and o.status = 'open'
  );

-- 3. Stop it happening again ------------------------------------------------
-- Partial, so it constrains only open orders: a table may have any number of
-- paid or cancelled orders in its history, but only one in progress.

drop index if exists orders_one_open_per_table;
create unique index orders_one_open_per_table
  on orders (table_id)
  where status = 'open' and table_id is not null;

commit;

-- Verify --------------------------------------------------------------------
--   -- expect no rows:
--   select table_id, count(*) from orders
--   where status = 'open' and table_id is not null
--   group by table_id having count(*) > 1;
--
--   -- expect no rows: tables marked occupied with no open order
--   select t.name, t.status from restaurant_tables t
--   where t.status <> 'free'
--     and not exists (select 1 from orders o where o.table_id = t.id and o.status = 'open');
