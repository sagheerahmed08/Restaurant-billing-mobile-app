-- Adds the restaurant-POS fields used by the Take Away and Orders modules.
-- Run this once in the Supabase SQL Editor before deploying this version.

alter table orders
  add column if not exists order_type text not null default 'dine_in',
  add column if not exists fulfillment_status text not null default 'pending';

alter table orders
  drop constraint if exists orders_order_type_check;
alter table orders
  add constraint orders_order_type_check check (order_type in ('dine_in', 'takeaway'));

alter table orders
  drop constraint if exists orders_fulfillment_status_check;
alter table orders
  add constraint orders_fulfillment_status_check check (fulfillment_status in ('pending', 'preparing', 'ready', 'completed', 'cancelled'));

update orders
set order_type = case when table_id is null then 'takeaway' else 'dine_in' end
where order_type is null or order_type = 'dine_in';

create index if not exists idx_orders_order_type on orders(order_type);
create index if not exists idx_orders_fulfillment_status on orders(fulfillment_status);
