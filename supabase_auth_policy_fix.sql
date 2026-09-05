-- Digitize POS — corrective patch for the orders UPDATE/DELETE policies.
--
-- Apply this if you ran supabase_auth_migration.sql before 2026-09-06.
-- Safe to run more than once. It only replaces two policies; no data changes.
--
-- The bug: the UPDATE policy repeated the "not already paid" test in its
-- WITH CHECK clause. WITH CHECK is evaluated against the NEW row, and settling
-- a bill sets status = 'paid' — so the new row failed its own check and the
-- update was rejected. Effect: any staff member who is not an owner could
-- never settle an order. Owners were unaffected, which is why this can hide.
--
-- USING  -> which existing rows you are allowed to touch (a settled invoice is
--           off limits unless you are the owner)
-- CHECK  -> what the row is allowed to look like afterwards (just: you're staff)

begin;

drop policy if exists orders_update on orders;
create policy orders_update on orders
  for update
  using (is_active_staff() and (status <> 'paid' or is_owner()))
  with check (is_active_staff());

-- Deleting an unpaid order is a legitimate rollback path — TakeawayOrder
-- removes the order it just created if its line items fail to insert. Only
-- settled invoices need owner rights.
drop policy if exists orders_delete on orders;
create policy orders_delete on orders
  for delete using (is_active_staff() and (status <> 'paid' or is_owner()));

commit;

-- Verify: should list orders_select, orders_insert, orders_update, orders_delete
-- select policyname, cmd from pg_policies where tablename = 'orders';
