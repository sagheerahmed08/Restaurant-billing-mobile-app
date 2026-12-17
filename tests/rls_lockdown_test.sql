-- Digitize POS — RLS lockdown verification test.
--
-- Run in the Supabase SQL Editor (or psql) after supabase_auth_hardening_migration.sql.
-- Wrapped in BEGIN ... ROLLBACK so nothing is modified.
-- Asserts:
--   1. No policy with qual = 'true' exists on any public table.
--   2. `anon` reads 0 rows from every table.
--   3. An `authenticated` user with no staff row (or is_active = false) reads 0 rows.

begin;

-- 1. Check no permissive `using (true)` policy remains on public tables.
do $$
declare
  v_bad text;
begin
  select string_agg(tablename || '.' || policyname, ', ')
  into v_bad
  from pg_policies
  where schemaname = 'public'
    and (qual = 'true' or with_check = 'true');

  if v_bad is not null then
    raise exception 'Permissive RLS policies still exist: %', v_bad;
  end if;
end $$;

-- 2. Verify `anon` reads zero rows from every table.
set local role anon;
select set_config('request.jwt.claims', '{}', true);

do $$
declare
  t text;
  c bigint;
begin
  foreach t in array array[
    'menu_categories', 'menu_items', 'menu_item_variants',
    'restaurant_tables', 'orders', 'order_items',
    'customers', 'shop_settings', 'staff', 'audit_log'
  ]
  loop
    execute format('select count(*) from public.%I', t) into c;
    if c <> 0 then
      raise exception 'RLS FAILURE: anon can read % rows from %', c, t;
    end if;
  end loop;
end $$;

reset role;

-- 3. Verify an authenticated user with no staff row reads zero rows.
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated', 'aal', 'aal1')::text,
  true
);

do $$
declare
  t text;
  c bigint;
begin
  foreach t in array array[
    'menu_categories', 'menu_items', 'menu_item_variants',
    'restaurant_tables', 'orders', 'order_items',
    'customers', 'shop_settings', 'staff', 'audit_log'
  ]
  loop
    execute format('select count(*) from public.%I', t) into c;
    if c <> 0 then
      raise exception 'RLS FAILURE: non-staff authenticated user can read % rows from %', c, t;
    end if;
  end loop;
end $$;

rollback;
