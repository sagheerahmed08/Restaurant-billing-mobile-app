-- Digitize POS — role-based access control, enforced in the database.
--
-- Run this in the Supabase SQL Editor. Safe to re-run.
--
-- It is self-contained: it includes the order state-transition guard, so this
-- migration supersedes supabase_order_state_migration.sql. Running that one
-- first is harmless; running only this one is enough.
--
-- Why: the app checks permissions to decide what to draw, and that is the
-- right thing for an interface to do, but it is not a security boundary. The
-- publishable key ships inside the app, so anything a cashier's phone can do,
-- a cashier can do by calling PostgREST directly. These policies are where the
-- rules actually hold.
--
-- The matrix below is the same one in src/lib/permissions.js. Keep them in step.
--
--   capability            owner  manager  cashier  server
--   orders.take             y       y        y        y
--   orders.settle           y       y        y        -
--   orders.close_free       y       y        y*       -
--   menu.manage             y       y        y        -
--   tables.manage           y       y        -        -
--   settings.shop           y       y        -        -
--   customers.manage        y       y        y        y* (read-only in the UI)
--   staff.view              y       y        -        -
--   staff.manage            y       -        -        -
--   staff.roles             y       -        -        -
--   invoice.edit            y       -        -        -
--   invoice.void            y       y        y*       -
--   reports.view            y       y        y        -
--   settings.access         y       y        y*       y* (own account + logout)
--
--   y* = the interface asks for confirmation first; the database allows it.

begin;

-- 1. The Server role ---------------------------------------------------------

alter table staff drop constraint if exists staff_role_check;
alter table staff
  add constraint staff_role_check check (role in ('owner', 'manager', 'cashier', 'server'));

-- 2. Who am I, and what may I do ---------------------------------------------

create or replace function app_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from staff where id = auth.uid() and is_active;
$$;

create or replace function app_can(capability text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case app_role()
    when 'owner' then true
    when 'manager' then capability not in ('staff.manage', 'staff.roles', 'invoice.edit')
    when 'cashier' then capability in (
      'orders.take', 'orders.settle', 'orders.close_free', 'menu.manage',
      'customers.manage', 'invoice.void', 'reports.view', 'settings.access')
    when 'server' then capability in ('orders.take', 'customers.manage', 'settings.access')
    else false
  end;
$$;

-- 3. Write policies by capability --------------------------------------------
-- Reading stays open to any active staff member: a server needs the menu to
-- take an order, and a cashier needs table names. It is writing that differs.

do $$
declare t text;
begin
  foreach t in array array['menu_categories', 'menu_items', 'menu_item_variants'] loop
    execute format('drop policy if exists %I on %I', 'staff_all_' || t, t);
    execute format('drop policy if exists %I on %I', 'rbac_read_' || t, t);
    execute format('drop policy if exists %I on %I', 'rbac_write_' || t, t);
    execute format('create policy %I on %I for select using (is_active_staff())', 'rbac_read_' || t, t);
    execute format(
      'create policy %I on %I for all using (app_can(''menu.manage'')) with check (app_can(''menu.manage''))',
      'rbac_write_' || t, t);
  end loop;
end $$;

drop policy if exists staff_all_restaurant_tables on restaurant_tables;
drop policy if exists rbac_tables_read on restaurant_tables;
drop policy if exists rbac_tables_status on restaurant_tables;
drop policy if exists rbac_tables_manage on restaurant_tables;
drop policy if exists rbac_tables_delete on restaurant_tables;

create policy rbac_tables_read on restaurant_tables
  for select using (is_active_staff());

-- Seating and clearing a table is part of taking an order, so anyone who may
-- take orders may change a table's status. Adding and removing tables is not.
create policy rbac_tables_status on restaurant_tables
  for update using (app_can('orders.take')) with check (app_can('orders.take'));

create policy rbac_tables_manage on restaurant_tables
  for insert with check (app_can('tables.manage'));

create policy rbac_tables_delete on restaurant_tables
  for delete using (app_can('tables.manage'));

drop policy if exists staff_all_shop_settings on shop_settings;
drop policy if exists rbac_settings_read on shop_settings;
drop policy if exists rbac_settings_write on shop_settings;

create policy rbac_settings_read on shop_settings
  for select using (is_active_staff());
create policy rbac_settings_write on shop_settings
  for all using (app_can('settings.shop')) with check (app_can('settings.shop'));

drop policy if exists staff_all_customers on customers;
drop policy if exists rbac_customers_read on customers;
drop policy if exists rbac_customers_write on customers;

create policy rbac_customers_read on customers
  for select using (is_active_staff());

-- A server may look a customer up but not create or change one; the app makes
-- that screen read-only for them, and this is what makes it true.
create policy rbac_customers_write on customers
  for all
  using (app_role() in ('owner', 'manager', 'cashier'))
  with check (app_role() in ('owner', 'manager', 'cashier'));

-- 4. Orders: the transition decides the capability ---------------------------
-- RLS cannot compare the old row with the new one, so settling, closing and
-- correcting are told apart in a trigger instead.

create or replace function guard_order_state()
returns trigger
language plpgsql
-- security definer so the guard does not depend on what the calling role has
-- been granted: it reads staff and auth, and a cashier's role has no business
-- holding rights on either.
security definer
set search_path = public
as $$
declare
  stages text[] := array['pending', 'preparing', 'ready', 'completed'];
  label  text;
  old_rank int;
  new_rank int;
begin
  -- Corrections have to stay possible, or this becomes the trap the owner role
  -- already taught us. A null uid is the SQL editor or a service key.
  -- app_role() is null for the SQL editor and for service-key callers: the
  -- admin paths that exist to fix what the app got wrong. Asking it rather
  -- than auth.uid() keeps every auth lookup inside one definer function.
  if app_role() is null or app_role() = 'owner' then
    return new;
  end if;

  label := coalesce(old.invoice_number, 'on ' || coalesce(old.table_name, 'takeaway'));

  -- Payment state ------------------------------------------------------------
  if old.status = 'paid' and new.status is distinct from 'paid' then
    raise exception 'Order % is already settled and cannot be reopened. Ask an owner to correct it.', label;
  end if;

  if old.status = 'cancelled' and new.status is distinct from 'cancelled' then
    raise exception 'Order % was closed without charge and cannot be reopened. Start a new order.', label;
  end if;

  -- Editing a settled invoice at all is an owner action.
  if old.status = 'paid' and not app_can('invoice.edit') then
    raise exception 'Order % is settled. Only an owner can change it.', label;
  end if;

  if old.status = 'open' and new.status = 'paid' and not app_can('orders.settle') then
    raise exception 'Your role cannot take payment. Ask a cashier to settle %.', label;
  end if;

  if old.status = 'open' and new.status = 'cancelled' and not app_can('orders.close_free') then
    raise exception 'Your role cannot close an order without charging.';
  end if;

  -- Kitchen state ------------------------------------------------------------
  if new.fulfillment_status is distinct from old.fulfillment_status then
    if old.fulfillment_status = 'cancelled' then
      raise exception 'Order % was cancelled. Start a new order instead.', label;
    end if;

    if new.fulfillment_status = 'cancelled' then
      if old.fulfillment_status = 'completed' then
        raise exception 'Order % is already completed, so it cannot be cancelled.', label;
      end if;
      return new;
    end if;

    old_rank := array_position(stages, old.fulfillment_status);
    new_rank := array_position(stages, new.fulfillment_status);

    if new_rank is null then
      raise exception 'Order %: % is not a kitchen stage.', label, new.fulfillment_status;
    end if;

    -- A stage this migration doesn't know about can only have come from an
    -- older schema; let it pass deliberately rather than on a null comparison.
    if old_rank is null then
      return new;
    end if;

    if new_rank <= old_rank then
      raise exception 'Order % cannot go from % back to %.', label, old.fulfillment_status, new.fulfillment_status;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists orders_guard_state on orders;
create trigger orders_guard_state
  before update on orders
  for each row execute function guard_order_state();

commit;

-- Verify ---------------------------------------------------------------------
--   select app_role(), app_can('tables.manage'), app_can('orders.settle');
--   select polname, tablename from pg_policies where polname like 'rbac_%' order by tablename;
--
-- Note: the SQL editor runs with no auth.uid(), so app_role() is null there and
-- app_can() returns false. That is expected — the editor bypasses RLS anyway.
