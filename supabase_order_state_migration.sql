-- Digitize POS — reject invalid order state transitions at the database.
--
-- Run this in the Supabase SQL Editor. Safe to re-run.
--
-- Why this exists: the app now guards these transitions, but the app is not
-- the only writer. Anything holding a key can PATCH /orders directly, and a
-- queue that is a few seconds stale on a second terminal will happily try to
-- settle a bill that is already closed. A paid order quietly reopening, or a
-- completed one sliding back into the kitchen queue, corrupts the day's
-- takings in a way nobody notices until cash-up — by which point the record
-- of what was actually taken, and on which tender, is already overwritten.
--
-- What stays allowed:
--   * open -> paid                        settling a bill
--   * open -> cancelled                   closing an order without charging
--   * pending -> preparing -> ready -> completed, and any forward skip
--     (settling jumps straight to completed from wherever the order was)
--   * anything still in progress -> cancelled
--   * owners, and the SQL editor itself, may still correct any of it
--
-- What is refused:
--   * paid -> open                        reopening a settled bill
--   * cancelled -> open                   reviving an order closed without charge
--   * completed or cancelled -> anything  both are final
--   * ready -> preparing, and every other backwards step

begin;

create or replace function guard_order_state()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  -- cancelled is deliberately absent: it is reachable from any unfinished
  -- state rather than sitting at a position in the line.
  stages text[] := array['pending', 'preparing', 'ready', 'completed'];
  label  text;
  old_rank int;
  new_rank int;
begin
  -- Corrections have to stay possible, or this becomes the trap the owner
  -- role already taught us: a rule with no way back needs SQL to undo, and
  -- the app has no path to it. Owners carry that right in the RLS policies
  -- already; a null uid is the SQL editor or a service key, which are the
  -- admin paths that exist precisely to fix what the app got wrong.
  if auth.uid() is null or is_owner() then
    return new;
  end if;

  -- Name the order the way the staff member sees it, so a refusal says which
  -- bill it is rather than a uuid.
  label := coalesce(old.invoice_number, 'on ' || coalesce(old.table_name, 'takeaway'));

  -- Payment state -----------------------------------------------------------
  if old.status = 'paid' and new.status is distinct from 'paid' then
    raise exception
      'Order % is already settled and cannot be reopened. Ask an owner to correct it.', label;
  end if;

  if old.status = 'cancelled' and new.status is distinct from 'cancelled' then
    raise exception
      'Order % was closed without charge and cannot be reopened. Start a new order.', label;
  end if;

  -- Kitchen state -----------------------------------------------------------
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
    -- older schema. Comparing against it would yield null and wave the write
    -- through on a technicality, so let it pass deliberately instead.
    if old_rank is null then
      return new;
    end if;

    if new_rank <= old_rank then
      raise exception 'Order % cannot go from % back to %.',
        label, old.fulfillment_status, new.fulfillment_status;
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

-- Verify -------------------------------------------------------------------
-- The trigger exempts the SQL editor (auth.uid() is null there), so these
-- statements are expected to SUCCEED when run here. They are listed so you can
-- see the shape of what the app is now prevented from doing:
--
--   update orders set status = 'open'                where status = 'paid';
--   update orders set fulfillment_status = 'pending' where fulfillment_status = 'completed';
--
-- To confirm the trigger is installed:
--
--   select tgname, tgenabled from pg_trigger where tgname = 'orders_guard_state';
--
-- Expect one row, tgenabled = 'O'.
