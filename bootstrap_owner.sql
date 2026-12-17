-- Digitize POS — one-off bootstrap for the first owner account.
--
-- Run AFTER supabase_auth_hardening_migration.sql.
--
-- Instructions:
--   1. Create the owner's user in Supabase Dashboard -> Authentication -> Users
--      (with email + password, "Auto Confirm User" checked).
--   2. Edit v_owner_email below if needed (or leave 'clash20116@gmail.com'),
--      then run this script once in the Supabase SQL Editor.
--   3. Once signed in, the owner can change the primary owner email anytime
--      directly inside the app under Settings -> Users & Staff.

begin;

do $$
declare
  v_owner_email text := 'clash20116@gmail.com';
  v_user record;
begin
  select id, email, raw_user_meta_data
  into v_user
  from auth.users
  where lower(email) = lower(v_owner_email)
  limit 1;

  if not found then
    raise exception 'No auth.users row found for %. Create the user in Authentication -> Users first.', v_owner_email;
  end if;

  insert into staff (id, email, full_name, role, is_active, must_change_password)
  values (
    v_user.id,
    v_user.email,
    coalesce(v_user.raw_user_meta_data ->> 'full_name', split_part(v_user.email, '@', 1)),
    'owner',
    true,
    false
  )
  on conflict (id) do update
  set role = 'owner',
      is_active = true,
      email = excluded.email;

  -- Record the primary owner email in shop_settings so App Settings reflects it.
  update shop_settings
  set owner_email = v_user.email
  where id = (select id from shop_settings limit 1);
end $$;

commit;
