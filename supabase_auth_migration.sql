-- Digitize POS — authentication, staff roles and RLS lockdown.
--
-- ⚠️  RUN THIS ONLY AFTER YOU HAVE CREATED YOUR FIRST USER.
--
-- This migration closes the currently wide-open row level security. Until now
-- every policy was `using (true)`, so anyone holding the publishable key in
-- src/lib/supabase.js could read, edit or delete any invoice. After this runs,
-- only signed-in staff can touch the data — which means an app with no user
-- account is an app that cannot load anything.
--
-- Order of operations:
--   1. Supabase Dashboard -> Authentication -> Users -> "Add user".
--      Create your own email + password. Tick "Auto Confirm User".
--   2. Run this file in the SQL Editor.
--   3. Sign in in the app. Your row in `staff` is created automatically on
--      first sign-in by the trigger below; the FIRST user becomes 'owner'.
--
-- To undo (restores open access, e.g. if you get locked out):
--   see the rollback block commented at the bottom of this file.

begin;

-- 1. Staff ------------------------------------------------------------------
-- One row per auth user. Roles gate what the app lets them do.
--   owner   — full access, including settings and voiding paid invoices
--   manager — full access except staff management
--   cashier — take and settle orders, no settings, no edits to paid invoices

create table if not exists staff (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  role text not null default 'cashier',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table staff drop constraint if exists staff_role_check;
alter table staff
  add constraint staff_role_check check (role in ('owner', 'manager', 'cashier'));

-- 2. Auto-provision a staff row on first sign-in ----------------------------
-- The very first account becomes the owner so you are never locked out of your
-- own restaurant; everyone after that starts as a cashier and is promoted by
-- an owner from Settings -> Users & Staff.

create or replace function handle_new_staff()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into staff (id, email, full_name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    case when (select count(*) from staff) = 0 then 'owner' else 'cashier' end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_staff();

-- Backfill anyone who already exists in auth.users.
insert into staff (id, email, full_name, role)
select
  u.id,
  u.email,
  coalesce(u.raw_user_meta_data ->> 'full_name', split_part(u.email, '@', 1)),
  case when row_number() over (order by u.created_at) = 1 then 'owner' else 'cashier' end
from auth.users u
on conflict (id) do nothing;

-- 3. Helper predicates ------------------------------------------------------

create or replace function is_active_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from staff
    where id = auth.uid() and is_active
  );
$$;

create or replace function is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from staff
    where id = auth.uid() and is_active and role = 'owner'
  );
$$;

-- 4. Replace the open policies ---------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'menu_categories', 'menu_items', 'menu_item_variants',
    'restaurant_tables', 'orders', 'order_items',
    'customers', 'shop_settings'
  ]
  loop
    execute format('drop policy if exists %I on %I', 'public_all_' || t, t);
    execute format('drop policy if exists %I on %I', 'staff_all_' || t, t);
    execute format(
      'create policy %I on %I for all using (is_active_staff()) with check (is_active_staff())',
      'staff_all_' || t, t
    );
  end loop;
end $$;

-- 5. Protect settled invoices ----------------------------------------------
-- A paid order is a financial record. Cashiers must not be able to rewrite the
-- amount after the fact; only an owner may correct one.

drop policy if exists staff_all_orders on orders;
drop policy if exists orders_select on orders;
drop policy if exists orders_insert on orders;
drop policy if exists orders_update on orders;
drop policy if exists orders_delete on orders;

create policy orders_select on orders
  for select using (is_active_staff());

create policy orders_insert on orders
  for insert with check (is_active_staff());

-- USING gates which EXISTING rows may be updated: an order that is already
-- paid is off limits unless you are the owner. WITH CHECK must NOT repeat that
-- test against the NEW row — settling a bill sets status to 'paid', so doing so
-- would make it impossible for a cashier to ever close a table.
create policy orders_update on orders
  for update
  using (is_active_staff() and (status <> 'paid' or is_owner()))
  with check (is_active_staff());

-- Deleting an unpaid order is a normal rollback path (e.g. a takeaway whose
-- line items failed to insert). Only settled invoices need owner rights.
create policy orders_delete on orders
  for delete using (is_active_staff() and (status <> 'paid' or is_owner()));

-- Line items on a settled order are equally immutable.
drop policy if exists staff_all_order_items on order_items;
drop policy if exists order_items_select on order_items;
drop policy if exists order_items_write on order_items;

create policy order_items_select on order_items
  for select using (is_active_staff());

create policy order_items_write on order_items
  for all
  using (
    is_active_staff() and (
      is_owner() or exists (select 1 from orders o where o.id = order_id and o.status <> 'paid')
    )
  )
  with check (
    is_active_staff() and (
      is_owner() or exists (select 1 from orders o where o.id = order_id and o.status <> 'paid')
    )
  );

-- 6. Staff table policies ---------------------------------------------------

alter table staff enable row level security;

drop policy if exists staff_read on staff;
create policy staff_read on staff
  for select using (is_active_staff());

drop policy if exists staff_manage on staff;
create policy staff_manage on staff
  for all using (is_owner()) with check (is_owner());

commit;

-- Rollback ------------------------------------------------------------------
-- If you lock yourself out, run this in the SQL Editor to restore open access:
--
-- do $$
-- declare t text;
-- begin
--   foreach t in array array['menu_categories','menu_items','menu_item_variants',
--     'restaurant_tables','orders','order_items','customers','shop_settings']
--   loop
--     execute format('drop policy if exists %I on %I', 'staff_all_' || t, t);
--     execute format('create policy %I on %I for all using (true) with check (true)',
--       'public_all_' || t, t);
--   end loop;
--   drop policy if exists orders_select on orders;
--   drop policy if exists orders_insert on orders;
--   drop policy if exists orders_update on orders;
--   drop policy if exists orders_delete on orders;
--   drop policy if exists order_items_select on order_items;
--   drop policy if exists order_items_write on order_items;
-- end $$;
