-- Digibill schema, reconstructed from application code for the new Supabase project.
-- Run this once in the Supabase Dashboard: SQL Editor -> New query -> paste -> Run.

create extension if not exists pgcrypto;

create table if not exists product_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  price numeric(12,2) not null default 0,
  category text,
  reference_number text,
  created_at timestamptz not null default now()
);

create table if not exists product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  size text not null,
  stock integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null unique,
  email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists sales (
  id uuid primary key default gen_random_uuid(),
  invoice_number text not null unique,
  customer_name text,
  customer_phone text,
  customer_email text,
  total_amount numeric(12,2) not null default 0,
  tax_amount numeric(12,2) not null default 0,
  payment_method text,
  payment_id text,
  customer_id uuid references customers(id),
  created_at timestamptz not null default now()
);

create table if not exists sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references sales(id) on delete cascade,
  product_id uuid references products(id),
  quantity integer not null default 1,
  unit_price numeric(12,2) not null default 0,
  total_price numeric(12,2) not null default 0,
  size text,
  created_at timestamptz not null default now()
);

create table if not exists shop_settings (
  id uuid primary key default gen_random_uuid(),
  shopname text,
  address text,
  phone text,
  email text,
  gstno text,
  currency jsonb default '{"name":"INR","symbol":"₹"}'::jsonb,
  taxrate numeric(5,4) default 0.18,
  returnpolicy text,
  dark_mode boolean default false,
  custom_fields jsonb default '{}'::jsonb,
  theme text default 'default',
  created_at timestamptz not null default now()
);

create index if not exists idx_product_variants_product_id on product_variants(product_id);
create index if not exists idx_sale_items_sale_id on sale_items(sale_id);
create index if not exists idx_sale_items_product_id on sale_items(product_id);
create index if not exists idx_sales_customer_id on sales(customer_id);
create index if not exists idx_sales_invoice_number on sales(invoice_number);
create index if not exists idx_customers_phone on customers(phone);

-- The app has no login/auth flow -- it talks to Supabase directly with the
-- publishable (anon) key embedded in the client. Matching the previous
-- project's setup, RLS is enabled with a permissive policy so the app keeps
-- working exactly as before. Anyone holding the publishable key (i.e. anyone
-- who has the app) can read/write this data -- same exposure as the old
-- project, just calling it out explicitly.
alter table product_categories enable row level security;
alter table products enable row level security;
alter table product_variants enable row level security;
alter table customers enable row level security;
alter table sales enable row level security;
alter table sale_items enable row level security;
alter table shop_settings enable row level security;

create policy "public_all_product_categories" on product_categories for all using (true) with check (true);
create policy "public_all_products" on products for all using (true) with check (true);
create policy "public_all_product_variants" on product_variants for all using (true) with check (true);
create policy "public_all_customers" on customers for all using (true) with check (true);
create policy "public_all_sales" on sales for all using (true) with check (true);
create policy "public_all_sale_items" on sale_items for all using (true) with check (true);
create policy "public_all_shop_settings" on shop_settings for all using (true) with check (true);

-- Enable realtime (used by useProducts.js / useSales.js subscriptions)
alter publication supabase_realtime add table products;
alter publication supabase_realtime add table product_variants;
alter publication supabase_realtime add table sales;
alter publication supabase_realtime add table sale_items;
