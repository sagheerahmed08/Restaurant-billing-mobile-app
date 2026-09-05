-- Patch: orders was created without a customer_id link to customers.
-- Safe to run even if already applied.
alter table orders add column if not exists customer_id uuid references customers(id);
create index if not exists idx_orders_customer_id on orders(customer_id);

-- Patch: track when a settled invoice was edited afterwards.
alter table orders add column if not exists updated_at timestamptz;
