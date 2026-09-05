-- Digitize POS — restore the owner role and stop the last owner being lost.
--
-- Run this in the Supabase SQL Editor. Safe to re-run.
--
-- Why this exists: role changes are gated on is_owner(), so an owner who
-- demotes themselves removes the only account that can grant the role back.
-- The restaurant is then permanently without an owner: no one can manage
-- staff, and no one can correct a settled invoice. Recovering needs SQL,
-- because the app itself no longer has a path to it.

begin;

-- 1. Make sure there is an owner ------------------------------------------
-- Promotes the earliest-created staff member if the restaurant has none.
-- Edit the email below if you want a specific person to hold the role.

update staff
set role = 'owner'
where id = (
  select id from staff
  where is_active
  order by created_at
  limit 1
)
and not exists (select 1 from staff where role = 'owner' and is_active);

-- 2. Refuse to remove the last owner --------------------------------------
-- Belt and braces: even if the UI lets it through, the database won't.

create or replace function guard_last_owner()
returns trigger
language plpgsql
as $$
begin
  -- Only care when an owner is losing the role or being deactivated.
  if old.role = 'owner' and (new.role <> 'owner' or new.is_active = false) then
    if (select count(*) from staff where role = 'owner' and is_active and id <> old.id) = 0 then
      raise exception 'Cannot remove the last owner — promote another staff member first.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists staff_guard_last_owner on staff;
create trigger staff_guard_last_owner
  before update on staff
  for each row execute function guard_last_owner();

commit;

-- Verify: should show exactly one owner.
-- select email, role, is_active from staff order by created_at;
