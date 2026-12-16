-- Digitize POS — hard deletes become an owner action.
--
-- Run this in the Supabase SQL Editor. Safe to re-run.
--
-- Why this exists: orders_delete was written when the only unsettled state was
-- 'open', and it lets any active staff member delete an order that is not
-- 'paid'. Closing an order without charging now also leaves status =
-- 'cancelled', which the same policy treats as freely deletable. Together
-- those give a cashier a complete path: take the cash, close the order without
-- billing it, then delete the record that the order was ever raised.
--
-- Deleting an order is not a counter operation, and the app already offers it
-- to owners only. This makes the database agree, so it holds for anything
-- talking to PostgREST directly rather than only for the UI.
--
-- The one exception kept below is the rollback the app depends on: a takeaway
-- order whose line items failed to insert is deleted immediately by whoever
-- was at the till, to avoid stranding a total with nothing behind it. That
-- order is still open and has no items, which is a state no real sale reaches.

begin;

drop policy if exists orders_delete on orders;

create policy orders_delete on orders
  for delete using (
    is_owner()
    or (
      is_active_staff()
      and status = 'open'
      and not exists (select 1 from order_items oi where oi.order_id = orders.id)
    )
  );

commit;

-- Note: deleting an order still removes its line items, because order_items
-- has ON DELETE CASCADE on order_id and a cascade is not filtered by the
-- referencing table's own policies. No change to order_items is needed.
--
-- Verify:
--   select polname, pg_get_expr(polqual, polrelid) as using_expr
--   from pg_policy where polname = 'orders_delete';
