-- Digitize POS — production auth hardening, AAL2 enforcement, audit log & POS PINs.
--
-- Run order:
--   1. restaurant_schema.sql (and table/takeaway/order migrations)
--   2. supabase_auth_migration.sql
--   3. supabase_rbac_migration.sql
--   4. supabase_owner_safety.sql
--   5. THIS FILE: supabase_auth_hardening_migration.sql
--   6. bootstrap_owner.sql (edit with your explicit owner email before running)
--
-- Safe to re-run (idempotent).

begin;

create extension if not exists pgcrypto with schema extensions;

-- 1. Staff table hardening --------------------------------------------------
-- New auth.users rows no longer receive a role or active status by default.
-- Only the admin-create-staff Edge Function or bootstrap_owner.sql grants access.

alter table staff alter column role drop not null;
alter table staff alter column role set default null;
alter table staff alter column is_active set default false;

alter table staff add column if not exists must_change_password boolean not null default false;
alter table staff add column if not exists pin_hash text;
alter table staff add column if not exists pin_failed_attempts integer not null default 0;
alter table staff add column if not exists pin_locked_until timestamptz;

alter table shop_settings add column if not exists owner_email text;

alter table staff drop constraint if exists staff_role_check;
alter table staff
  add constraint staff_role_check
  check (role is null or role in ('owner', 'manager', 'cashier', 'server'));

-- Remove "first user becomes owner" race and default cashier grant.
create or replace function handle_new_staff()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into staff (id, email, full_name, role, is_active, must_change_password)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    null,
    false,
    coalesce((new.raw_user_meta_data ->> 'must_change_password')::boolean, false)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- 2. AAL2 (TOTP MFA) enforcement for owner-only actions ---------------------

create or replace function is_aal2()
returns boolean
language sql
stable
as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2';
$$;

create or replace function app_can(capability text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case app_role()
    when 'owner' then
      case
        when capability in ('staff.manage', 'staff.roles', 'invoice.edit') then is_aal2()
        else true
      end
    when 'manager' then capability not in ('staff.manage', 'staff.roles', 'invoice.edit')
    when 'cashier' then capability in (
      'orders.take', 'orders.settle', 'orders.close_free', 'menu.manage',
      'customers.manage', 'invoice.void', 'reports.view', 'settings.access')
    when 'server' then capability in ('orders.take', 'customers.manage', 'settings.access')
    else false
  end;
$$;

-- Staff management requires active owner + AAL2 session.
drop policy if exists staff_read on staff;
create policy staff_read on staff
  for select using (is_active_staff());

drop policy if exists staff_manage on staff;
create policy staff_manage on staff
  for all
  using (is_owner() and is_aal2())
  with check (is_owner() and is_aal2());

-- Staff may clear their own must_change_password flag or update own name?
-- Keep role/is_active locked to owner+AAL2; self-service password-changed flag
-- is cleared via a dedicated security-definer RPC below.

create or replace function clear_must_change_password()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  update staff
  set must_change_password = false
  where id = auth.uid();
end;
$$;

revoke all on function clear_must_change_password() from public;
grant execute on function clear_must_change_password() to authenticated;

-- 3. Audit log --------------------------------------------------------------

create table if not exists audit_log (
  id uuid primary key default gen_random_uuid(),
  event_type text not null,
  actor_id uuid references auth.users(id) on delete set null,
  actor_email text,
  target_id uuid,
  target_email text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_log_created_at on audit_log (created_at desc);
create index if not exists idx_audit_log_event_type on audit_log (event_type);

alter table audit_log enable row level security;

drop policy if exists audit_read on audit_log;
create policy audit_read on audit_log
  for select using (app_can('audit.view'));

-- No direct insert/update/delete policies for authenticated/anon on audit_log;
-- writes go through service-role Edge Functions or log_audit_event().

create or replace function log_audit_event(
  p_event_type text,
  p_target_id uuid default null,
  p_target_email text default null,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
begin
  if v_uid is null then
    return;
  end if;
  select email into v_email from staff where id = v_uid;
  insert into audit_log (event_type, actor_id, actor_email, target_id, target_email, metadata)
  values (p_event_type, v_uid, v_email, p_target_id, p_target_email, coalesce(p_metadata, '{}'::jsonb));
end;
$$;

revoke all on function log_audit_event(text, uuid, text, jsonb) from public;
grant execute on function log_audit_event(text, uuid, text, jsonb) to authenticated;

-- 4. Shared-device POS PIN RPCs (pgcrypto bcrypt + 5-attempt lockout) -------

create or replace function set_own_pos_pin(p_pin text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if auth.uid() is null or not is_active_staff() then
    raise exception 'Active staff session required';
  end if;
  if p_pin is null or p_pin !~ '^\d{4,6}$' then
    raise exception 'PIN must be 4 to 6 digits';
  end if;
  update staff
  set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf', 10)),
      pin_failed_attempts = 0,
      pin_locked_until = null
  where id = auth.uid();

  perform log_audit_event('pos.pin_set', auth.uid(), null, '{}'::jsonb);
end;
$$;

revoke all on function set_own_pos_pin(text) from public;
grant execute on function set_own_pos_pin(text) to authenticated;

-- Called by the verify-pin Edge Function (service role) so lockout state is atomic.
create or replace function verify_pos_pin_internal(p_staff_id uuid, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row staff%rowtype;
  v_now timestamptz := now();
  v_attempts int;
begin
  select * into v_row from staff where id = p_staff_id for update;
  if not found or not v_row.is_active then
    return jsonb_build_object('ok', false, 'reason', 'inactive');
  end if;

  if v_row.pin_hash is null then
    return jsonb_build_object('ok', false, 'reason', 'no_pin');
  end if;

  if v_row.pin_locked_until is not null and v_row.pin_locked_until > v_now then
    return jsonb_build_object(
      'ok', false,
      'reason', 'locked',
      'locked_until', v_row.pin_locked_until
    );
  end if;

  if extensions.crypt(p_pin, v_row.pin_hash) = v_row.pin_hash then
    update staff
    set pin_failed_attempts = 0,
        pin_locked_until = null
    where id = p_staff_id;

    insert into audit_log (event_type, actor_id, actor_email, target_id, target_email, metadata)
    values ('pos.pin_verified', p_staff_id, v_row.email, p_staff_id, v_row.email, '{}'::jsonb);

    return jsonb_build_object(
      'ok', true,
      'staff', jsonb_build_object(
        'id', v_row.id,
        'email', v_row.email,
        'full_name', v_row.full_name,
        'role', v_row.role
      )
    );
  else
    v_attempts := coalesce(v_row.pin_failed_attempts, 0) + 1;
    update staff
    set pin_failed_attempts = v_attempts,
        pin_locked_until = case when v_attempts >= 5 then v_now + interval '15 minutes' else null end
    where id = p_staff_id;

    insert into audit_log (event_type, actor_id, actor_email, target_id, target_email, metadata)
    values ('pos.pin_failed', p_staff_id, v_row.email, p_staff_id, v_row.email,
            jsonb_build_object('attempts', v_attempts));

    return jsonb_build_object(
      'ok', false,
      'reason', case when v_attempts >= 5 then 'locked' else 'invalid' end,
      'attempts_remaining', greatest(0, 5 - v_attempts)
    );
  end if;
end;
$$;

revoke all on function verify_pos_pin_internal(uuid, text) from public;
grant execute on function verify_pos_pin_internal(uuid, text) to service_role;

-- 5. RLS audit & cleanup ----------------------------------------------------
-- Ensure every table has RLS enabled and no open public_all_* policy remains.

do $$
declare
  t text;
begin
  foreach t in array array[
    'menu_categories', 'menu_items', 'menu_item_variants',
    'restaurant_tables', 'orders', 'order_items',
    'customers', 'shop_settings', 'staff', 'audit_log'
  ]
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', 'public_all_' || t, t);
  end loop;
end $$;

commit;
