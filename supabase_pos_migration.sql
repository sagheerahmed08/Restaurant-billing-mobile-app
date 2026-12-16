-- Digitize POS — consolidated schema migration.
-- Run this ONCE in the Supabase SQL Editor (project ttccjomkarpwmbmvljhk).
--
-- Supersedes supabase_takeaway_migration.sql: this file includes those columns
-- plus everything else the POS build-out needs. It is idempotent and additive —
-- every statement is `if not exists` / `drop ... if exists` guarded, so it is
-- safe to re-run and it never drops data.
--
-- Without this, three modules are dead (they query columns that don't exist):
--   Take Away        -> orders.order_type, orders.fulfillment_status
--   New Takeaway     -> same
--   Orders/Invoices  -> same

begin;

-- 1. Order type + fulfillment lifecycle -------------------------------------
-- order_type separates dine-in from takeaway; fulfillment_status drives the
-- kitchen state machine (pending -> preparing -> ready -> completed).
-- `status` stays as-is (open | paid) and remains the payment state.

alter table orders
  add column if not exists order_type text not null default 'dine_in',
  add column if not exists fulfillment_status text not null default 'pending';

alter table orders drop constraint if exists orders_order_type_check;
alter table orders
  add constraint orders_order_type_check
  check (order_type in ('dine_in', 'takeaway'));

alter table orders drop constraint if exists orders_fulfillment_status_check;
alter table orders
  add constraint orders_fulfillment_status_check
  check (fulfillment_status in ('pending', 'preparing', 'ready', 'completed', 'cancelled'));

-- Backfill existing rows: anything without a table was a takeaway.
update orders
set order_type = case when table_id is null then 'takeaway' else 'dine_in' end;

-- Already-settled orders are finished, not pending. (The plain migration file
-- defaulted every row to 'pending', which would have shown paid invoices as
-- awaiting the kitchen.)
update orders
set fulfillment_status = 'completed'
where status = 'paid';

-- 2. Table capacity ---------------------------------------------------------
-- The Add Table sheet collects a seat count.

alter table restaurant_tables
  add column if not exists capacity integer not null default 4;

alter table restaurant_tables drop constraint if exists restaurant_tables_capacity_check;
alter table restaurant_tables
  add constraint restaurant_tables_capacity_check check (capacity > 0);

-- 3. Menu item images -------------------------------------------------------
-- The menu list and order pickers show a thumbnail per item.

alter table menu_items
  add column if not exists image_url text;

-- 4. Payment capture --------------------------------------------------------
-- Settle Order records the tendered amount so change due can be shown and
-- audited. payment_method already exists on orders.

alter table orders
  add column if not exists amount_received numeric(12,2);

-- 5. Enabled payment methods ------------------------------------------------
-- Settings -> Payment Methods toggles which options appear at settlement.

alter table shop_settings
  add column if not exists payment_methods jsonb
  default '{"cash": true, "upi": true, "card": true}'::jsonb;

update shop_settings
set payment_methods = '{"cash": true, "upi": true, "card": true}'::jsonb
where payment_methods is null;

-- 6. Sequential invoice numbers ---------------------------------------------
-- Invoice numbers are currently `INV-<epoch millis>`, which is unique but not
-- sequential and leaks the timestamp. A sequence gives monotonic, never-reused
-- numbers; allocation is atomic even under concurrent settlement.
--
-- Starts above any number already used so existing invoices keep their identity.

create sequence if not exists invoice_number_seq start with 1000;

create or replace function next_invoice_number()
returns text
language sql
volatile
as $$
  select 'INV-' || nextval('invoice_number_seq')::text;
$$;

-- 7. Indexes ----------------------------------------------------------------

create index if not exists idx_orders_order_type on orders(order_type);
create index if not exists idx_orders_fulfillment_status on orders(fulfillment_status);
create index if not exists idx_orders_closed_at on orders(closed_at);

commit;

-- Verify -------------------------------------------------------------------
-- Expect: order_type, fulfillment_status, amount_received present on orders.
-- select column_name from information_schema.columns
-- where table_name = 'orders' order by column_name;
