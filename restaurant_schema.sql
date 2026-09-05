-- Migration: pivot from dress-shop retail schema to restaurant POS schema.
-- Run this once in the Supabase SQL Editor for the new project.
-- Drops the old dress-shop tables (products/sales) and replaces them with
-- menu/table/order tables. `customers` and `shop_settings` are kept and
-- extended rather than dropped.

drop table if exists sale_items cascade;
drop table if exists sales cascade;
drop table if exists product_variants cascade;
drop table if exists products cascade;
drop table if exists product_categories cascade;

create extension if not exists pgcrypto;

-- Menu -----------------------------------------------------------------

create table if not exists menu_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists menu_items (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text,
  price numeric(12,2) not null default 0,
  description text,
  is_available boolean not null default true,
  created_at timestamptz not null default now()
);

-- Optional per-item variants with their own price, e.g. Half/Full, Small/Large.
-- A menu item with no rows here just uses its own base price.
create table if not exists menu_item_variants (
  id uuid primary key default gen_random_uuid(),
  menu_item_id uuid not null references menu_items(id) on delete cascade,
  name text not null,
  price numeric(12,2) not null default 0,
  created_at timestamptz not null default now()
);

-- Tables -----------------------------------------------------------------

create table if not exists restaurant_tables (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  status text not null default 'free', -- free | occupied | bill_requested
  created_at timestamptz not null default now()
);

-- Orders -------------------------------------------------------------------
-- An order is the open running tab for a table. Items get added to it over
-- multiple rounds while status = 'open'. Settling the bill sets status =
-- 'paid' and frees the table.

create table if not exists orders (
  id uuid primary key default gen_random_uuid(),
  table_id uuid references restaurant_tables(id) on delete set null,
  table_name text,
  status text not null default 'open', -- open | paid
  customer_id uuid references customers(id),
  customer_name text,
  customer_phone text,
  subtotal numeric(12,2) not null default 0,
  discount_type text,          -- 'flat' | 'percent' | null
  discount_value numeric(12,2) not null default 0,
  discount_amount numeric(12,2) not null default 0,
  tax_amount numeric(12,2) not null default 0,
  total_amount numeric(12,2) not null default 0,
  payment_method text,         -- CASH | UPI | CARD
  invoice_number text unique,
  whatsapp_status text,        -- null | sent | failed
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  updated_at timestamptz       -- set only when a settled invoice is edited afterwards
);

create table if not exists order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  menu_item_id uuid references menu_items(id),
  item_name text not null,
  variant_name text,
  unit_price numeric(12,2) not null default 0,
  quantity integer not null default 1,
  total_price numeric(12,2) not null default 0,
  created_at timestamptz not null default now()
);

-- Customers (kept from the previous schema) --------------------------------

create table if not exists customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null unique,
  email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Settings (kept, extended with WhatsApp config) ---------------------------

create table if not exists shop_settings (
  id uuid primary key default gen_random_uuid(),
  shopname text,
  address text,
  phone text,
  email text,
  gstno text,
  currency jsonb default '{"name":"INR","symbol":"₹"}'::jsonb,
  taxrate numeric(5,4) default 0.05,
  returnpolicy text,
  dark_mode boolean default false,
  custom_fields jsonb default '{}'::jsonb,
  theme text default 'default',
  created_at timestamptz not null default now()
);

alter table shop_settings add column if not exists whatsapp_phone_number_id text;
alter table shop_settings add column if not exists whatsapp_template_name text default 'bill_notification';

-- Indexes --------------------------------------------------------------

create index if not exists idx_menu_items_category on menu_items(category);
create index if not exists idx_menu_item_variants_menu_item_id on menu_item_variants(menu_item_id);
create index if not exists idx_orders_table_id on orders(table_id);
create index if not exists idx_orders_customer_id on orders(customer_id);
create index if not exists idx_orders_status on orders(status);
create index if not exists idx_order_items_order_id on order_items(order_id);
create index if not exists idx_order_items_menu_item_id on order_items(menu_item_id);
create index if not exists idx_customers_phone on customers(phone);

-- RLS ---------------------------------------------------------------------
-- Same open-access model as before: this app has no login screen and talks
-- to Supabase with only the publishable key embedded in the client.

alter table menu_categories enable row level security;
alter table menu_items enable row level security;
alter table menu_item_variants enable row level security;
alter table restaurant_tables enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;
alter table customers enable row level security;
alter table shop_settings enable row level security;

drop policy if exists "public_all_menu_categories" on menu_categories;
create policy "public_all_menu_categories" on menu_categories for all using (true) with check (true);
drop policy if exists "public_all_menu_items" on menu_items;
create policy "public_all_menu_items" on menu_items for all using (true) with check (true);
drop policy if exists "public_all_menu_item_variants" on menu_item_variants;
create policy "public_all_menu_item_variants" on menu_item_variants for all using (true) with check (true);
drop policy if exists "public_all_restaurant_tables" on restaurant_tables;
create policy "public_all_restaurant_tables" on restaurant_tables for all using (true) with check (true);
drop policy if exists "public_all_orders" on orders;
create policy "public_all_orders" on orders for all using (true) with check (true);
drop policy if exists "public_all_order_items" on order_items;
create policy "public_all_order_items" on order_items for all using (true) with check (true);
drop policy if exists "public_all_customers" on customers;
create policy "public_all_customers" on customers for all using (true) with check (true);
drop policy if exists "public_all_shop_settings" on shop_settings;
create policy "public_all_shop_settings" on shop_settings for all using (true) with check (true);

-- Realtime ------------------------------------------------------------
-- Guarded with a DO block since ADD TABLE errors if already a member.
DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE restaurant_tables;
  EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE orders;
  EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE order_items;
  EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE menu_items;
  EXCEPTION WHEN duplicate_object THEN NULL; END;
END $$;

-- Seed default tables (Table 1 .. Table 8) -------------------------------
-- Safe to re-run: existing tables with the same name are left untouched.
insert into restaurant_tables (name)
select 'Table ' || n
from generate_series(1, 8) as n
on conflict (name) do nothing;
