-- Digitize POS — Security & Atomic Order Persistence Migration
--
-- Run this ONCE in the Supabase SQL Editor (project ttccjomkarpwmbmvljhk).
-- Idempotent and safe to re-run.
--
-- Fixes addressed:
-- 1. Hide staff.pin_hash from client SELECT * / PostgREST queries while exposing
--    a safe generated boolean column `staff.has_pin`.
-- 2. Restrict client-callable `log_audit_event` RPC to self-events only
--    ('auth.signed_in', 'auth.signed_out', 'pos.pin_locked') and move
--    privileged audit events (invoice deletion/void/edit, staff role/status
--    changes, PIN setup/verification) into server-side triggers & RPCs via
--    `log_audit_event_internal`.
-- 3. Add atomic `save_pos_order` RPC with server-side menu pricing, shop tax
--    calculation, split payment validation, and transactional customer/order/
--    order_items writes.
-- 4. Harden `update_settled_invoice` to enforce authoritative menu pricing,
--    recomputed totals, and `log_audit_event_internal`.

begin;

-- 1. Expose safe `has_pin` & revoke `pin_hash` read access from clients -----

alter table public.staff
  add column if not exists has_pin boolean
  generated always as (pin_hash is not null and pin_hash <> '') stored;

revoke select on table public.staff from public, anon, authenticated;
grant select (
  id,
  email,
  full_name,
  role,
  is_active,
  must_change_password,
  pin_failed_attempts,
  pin_locked_until,
  can_edit_invoices,
  has_pin,
  created_at
) on table public.staff to authenticated;

-- Keep owner UPDATE privileges intact via RLS, explicitly listing editable columns.
revoke update on table public.staff from anon, authenticated;
grant update (
  full_name,
  role,
  is_active,
  can_edit_invoices
) on table public.staff to authenticated;

-- 2. Internal-only audit writer & locked-down client `log_audit_event` --------

create or replace function public.log_audit_event_internal(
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
  v_actor_id uuid := auth.uid();
  v_actor_email text;
begin
  if v_actor_id is not null then
    select email into v_actor_email from staff where id = v_actor_id;
  end if;

  if v_actor_email is null and p_target_email is not null and v_actor_id is null then
    v_actor_email := p_target_email;
  end if;

  insert into audit_log (event_type, actor_id, actor_email, target_id, target_email, metadata)
  values (
    p_event_type,
    v_actor_id,
    v_actor_email,
    p_target_id,
    p_target_email,
    coalesce(p_metadata, '{}'::jsonb)
  );
end;
$$;

revoke all on function public.log_audit_event_internal(text, uuid, text, jsonb) from public, anon, authenticated;

-- Client-callable audit RPC is now strictly scoped to self-session events.
create or replace function public.log_audit_event(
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
  v_actor_id uuid := auth.uid();
  v_actor_email text;
begin
  if v_actor_id is null or not is_active_staff() then
    return;
  end if;

  if p_event_type not in ('auth.signed_in', 'auth.signed_out', 'pos.pin_locked') then
    raise exception 'Audit event "%" is server-controlled and cannot be logged directly by clients.', p_event_type;
  end if;

  select email into v_actor_email from staff where id = v_actor_id;

  insert into audit_log (event_type, actor_id, actor_email, target_id, target_email, metadata)
  values (
    p_event_type,
    v_actor_id,
    v_actor_email,
    v_actor_id,
    v_actor_email,
    coalesce(p_metadata, '{}'::jsonb)
  );
end;
$$;

revoke all on function public.log_audit_event(text, uuid, text, jsonb) from public, anon;
grant execute on function public.log_audit_event(text, uuid, text, jsonb) to authenticated;

-- Update set_own_pos_pin to use log_audit_event_internal.
create or replace function public.set_own_pos_pin(p_pin text)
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

  perform log_audit_event_internal('pos.pin_set', auth.uid(), null, '{}'::jsonb);
end;
$$;

revoke all on function public.set_own_pos_pin(text) from public, anon;
grant execute on function public.set_own_pos_pin(text) to authenticated;

-- Lock down verify_pos_pin_internal to service_role only.
revoke all on function public.verify_pos_pin_internal(uuid, text) from public, anon, authenticated;
grant execute on function public.verify_pos_pin_internal(uuid, text) to service_role;

-- 3. Server-side audit triggers on orders and staff -------------------------

create or replace function public.audit_order_lifecycle()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    perform log_audit_event_internal(
      'invoice.deleted',
      old.id,
      null,
      jsonb_build_object(
        'invoice_number', old.invoice_number,
        'total_amount', old.total_amount,
        'status', old.status,
        'order_type', old.order_type
      )
    );
    return old;
  end if;

  if tg_op = 'UPDATE' then
    if old.status = 'open' and new.status = 'cancelled' then
      perform log_audit_event_internal(
        'invoice.voided',
        new.id,
        null,
        jsonb_build_object(
          'invoice_number', new.invoice_number,
          'total_amount', new.total_amount,
          'order_type', new.order_type
        )
      );
    end if;
    return new;
  end if;

  return null;
end;
$$;

drop trigger if exists trg_audit_order_delete on public.orders;
create trigger trg_audit_order_delete
  before delete on public.orders
  for each row execute function public.audit_order_lifecycle();

drop trigger if exists trg_audit_order_void on public.orders;
create trigger trg_audit_order_void
  after update of status on public.orders
  for each row execute function public.audit_order_lifecycle();

create or replace function public.audit_staff_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.role is distinct from new.role then
    perform log_audit_event_internal(
      'staff.role_changed',
      new.id,
      new.email,
      jsonb_build_object('old_role', old.role, 'new_role', new.role)
    );
  end if;

  if old.is_active is distinct from new.is_active then
    perform log_audit_event_internal(
      case when new.is_active then 'staff.reactivated' else 'staff.deactivated' end,
      new.id,
      new.email,
      '{}'::jsonb
    );
  end if;

  if old.can_edit_invoices is distinct from new.can_edit_invoices then
    perform log_audit_event_internal(
      'staff.invoice_edit_access_changed',
      new.id,
      new.email,
      jsonb_build_object('can_edit_invoices', new.can_edit_invoices)
    );
  end if;

  return new;
end;
$$;

drop trigger if exists trg_audit_staff_changes on public.staff;
create trigger trg_audit_staff_changes
  after update on public.staff
  for each row execute function public.audit_staff_changes();

-- 4. Atomic `save_pos_order` RPC with strict server-side menu pricing -------

create or replace function public.save_pos_order(
  p_order_id uuid default null,
  p_order_type text default 'takeaway',
  p_customer_name text default null,
  p_customer_phone text default null,
  p_discount_type text default 'flat',
  p_discount_value numeric default 0,
  p_payment_method text default null,
  p_amount_received numeric default null,
  p_items jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order_id uuid;
  v_existing orders%rowtype;
  v_order_type text;
  v_table_name text;
  v_invoice_number text;
  v_clean_phone text;
  v_clean_name text;
  v_default_customer text;
  v_customer_id uuid;
  v_tax_rate numeric := 0.05;
  v_subtotal numeric := 0;
  v_discount_type text;
  v_discount_val numeric;
  v_discount_amount numeric := 0;
  v_taxable numeric := 0;
  v_tax_amount numeric := 0;
  v_total_amount numeric := 0;
  v_pm text;
  v_amount_received numeric := null;
  v_split_matches text[];
  v_split_cash numeric;
  v_split_upi numeric;
  v_item jsonb;
  v_menu_id uuid;
  v_variant_id uuid;
  v_variant_name text;
  v_qty integer;
  v_menu_row menu_items%rowtype;
  v_variant_price numeric;
  v_unit_price numeric;
  v_line_total numeric;
  v_resolved_items jsonb := '[]'::jsonb;
  v_settled boolean := false;
begin
  if auth.uid() is null or not is_active_staff() then
    raise exception 'Active staff session required';
  end if;

  if not app_can('orders.take') then
    raise exception 'Your role does not have permission to save orders.';
  end if;

  v_pm := nullif(trim(coalesce(p_payment_method, '')), '');
  v_settled := v_pm is not null;

  if v_settled and not app_can('orders.settle') then
    raise exception 'Your role does not have permission to settle payments.';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'An order must contain at least one item.';
  end if;

  if p_order_id is not null then
    select * into v_existing from orders where id = p_order_id for update;
    if not found then
      raise exception 'Order not found';
    end if;
    if v_existing.status <> 'open' then
      raise exception 'This order has already been settled or closed.';
    end if;
    v_order_id := v_existing.id;
    v_order_type := coalesce(v_existing.order_type, p_order_type, 'takeaway');
    v_invoice_number := coalesce(v_existing.invoice_number, next_invoice_number());
  else
    v_order_type := coalesce(nullif(trim(p_order_type), ''), 'takeaway');
    if v_order_type not in ('dine_in', 'takeaway') then
      raise exception 'Invalid order type: %', v_order_type;
    end if;
    v_invoice_number := next_invoice_number();
  end if;

  v_table_name := case when v_order_type = 'dine_in' then 'Dine In' else 'Take Away' end;
  v_default_customer := case when v_order_type = 'dine_in' then 'Dine-in guest' else 'Walk-in customer' end;
  v_clean_phone := nullif(trim(coalesce(p_customer_phone, '')), '');
  v_clean_name := nullif(trim(coalesce(p_customer_name, '')), '');

  -- Resolve every line item price authoritatively from menu_items / menu_item_variants.
  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_menu_id := nullif(trim(coalesce(v_item->>'menu_item_id', '')), '')::uuid;
    if v_menu_id is null then
      raise exception 'Each order item must reference a valid menu_item_id.';
    end if;

    select * into v_menu_row from menu_items where id = v_menu_id;
    if not found then
      raise exception 'Menu item % does not exist.', v_menu_id;
    end if;

    if p_order_id is null and coalesce(v_menu_row.is_available, true) = false then
      raise exception 'Menu item "%" is currently unavailable.', v_menu_row.name;
    end if;

    v_qty := coalesce((v_item->>'quantity')::integer, 1);
    if v_qty < 1 or v_qty > 999 then
      raise exception 'Item quantity must be between 1 and 999.';
    end if;

    v_variant_id := nullif(trim(coalesce(v_item->>'variant_id', '')), '')::uuid;
    v_variant_name := nullif(trim(coalesce(v_item->>'variant_name', '')), '');

    if v_variant_id is not null or v_variant_name is not null then
      select mv.price, mv.name
      into v_variant_price, v_variant_name
      from menu_item_variants mv
      where mv.menu_item_id = v_menu_id
        and (
          (v_variant_id is not null and mv.id = v_variant_id)
          or (v_variant_name is not null and mv.name = v_variant_name)
        )
      limit 1;

      if not found then
        raise exception 'Variant "%" for menu item "%" was not found.', coalesce(v_variant_name, v_variant_id::text), v_menu_row.name;
      end if;
      v_unit_price := round(v_variant_price::numeric, 2);
    else
      v_unit_price := round(v_menu_row.price::numeric, 2);
    end if;

    v_line_total := round(v_unit_price * v_qty, 2);
    v_subtotal := round(v_subtotal + v_line_total, 2);

    v_resolved_items := v_resolved_items || jsonb_build_array(
      jsonb_build_object(
        'menu_item_id', v_menu_id,
        'item_name', v_menu_row.name,
        'variant_name', v_variant_name,
        'unit_price', v_unit_price,
        'quantity', v_qty,
        'total_price', v_line_total
      )
    );
  end loop;

  -- Compute totals using shop_settings.taxrate on the server.
  select coalesce(taxrate, 0.05)
  into v_tax_rate
  from shop_settings
  order by created_at asc
  limit 1;

  v_tax_rate := greatest(0, coalesce(v_tax_rate, 0.05));
  v_discount_type := case when lower(coalesce(p_discount_type, 'flat')) = 'percent' then 'percent' else 'flat' end;
  v_discount_val := greatest(0, coalesce(p_discount_value, 0));

  if v_discount_type = 'percent' then
    v_discount_amount := round(v_subtotal * (least(100, v_discount_val) / 100.0), 2);
  else
    v_discount_amount := round(least(v_subtotal, v_discount_val), 2);
  end if;

  v_taxable := round(greatest(0, v_subtotal - v_discount_amount), 2);
  v_tax_amount := round(v_taxable * v_tax_rate, 2);
  v_total_amount := round(v_taxable + v_tax_amount, 2);

  -- Validate settlement payment details against authoritative server total.
  if v_settled then
    if v_pm in ('CASH', 'UPI', 'CARD') then
      if v_pm = 'CASH' then
        if p_amount_received is not null then
          v_amount_received := round(p_amount_received, 2);
          if v_amount_received + 0.01 < v_total_amount then
            raise exception 'Cash received (%) is less than bill total (%).', v_amount_received, v_total_amount;
          end if;
        else
          v_amount_received := v_total_amount;
        end if;
      else
        v_amount_received := null;
      end if;
    else
      v_split_matches := regexp_match(v_pm, '^SPLIT \(CASH ([0-9]+(?:\.[0-9]+)?) \+ UPI ([0-9]+(?:\.[0-9]+)?)\)$');
      if v_split_matches is null then
        raise exception 'Unsupported payment method format: %', v_pm;
      end if;
      v_split_cash := round(v_split_matches[1]::numeric, 2);
      v_split_upi := round(v_split_matches[2]::numeric, 2);
      if v_split_cash <= 0 or v_split_upi <= 0 then
        raise exception 'Split payment requires positive Cash and UPI amounts.';
      end if;
      if abs((v_split_cash + v_split_upi) - v_total_amount) > 0.02 then
        raise exception 'Split total (% + %) must match bill total (%).', v_split_cash, v_split_upi, v_total_amount;
      end if;
      v_pm := format('SPLIT (CASH %s + UPI %s)', to_char(v_split_cash, 'FM999999990.00'), to_char(v_split_upi, 'FM999999990.00'));
      v_amount_received := v_split_cash;
    end if;
  end if;

  -- Customer upsert inside the same transaction when phone is provided.
  if v_clean_phone is not null then
    insert into customers (name, phone)
    values (coalesce(v_clean_name, v_default_customer), v_clean_phone)
    on conflict (phone) do update
      set name = coalesce(nullif(trim(p_customer_name), ''), customers.name),
          updated_at = now()
    returning id into v_customer_id;
  end if;

  if v_order_id is null then
    insert into orders (
      order_type,
      table_name,
      status,
      fulfillment_status,
      invoice_number,
      customer_id,
      customer_name,
      customer_phone,
      subtotal,
      discount_type,
      discount_value,
      discount_amount,
      tax_amount,
      total_amount,
      payment_method,
      amount_received,
      closed_at
    )
    values (
      v_order_type,
      v_table_name,
      'open',
      'pending',
      v_invoice_number,
      v_customer_id,
      coalesce(v_clean_name, v_default_customer),
      v_clean_phone,
      v_subtotal,
      v_discount_type,
      v_discount_val,
      v_discount_amount,
      v_tax_amount,
      v_total_amount,
      null,
      null,
      null
    )
    returning id into v_order_id;
  else
    delete from order_items where order_id = v_order_id;

    update orders
    set customer_id = v_customer_id,
        customer_name = coalesce(v_clean_name, v_default_customer),
        customer_phone = v_clean_phone,
        subtotal = v_subtotal,
        discount_type = v_discount_type,
        discount_value = v_discount_val,
        discount_amount = v_discount_amount,
        tax_amount = v_tax_amount,
        total_amount = v_total_amount,
        updated_at = now()
    where id = v_order_id;
  end if;

  insert into order_items (
    order_id,
    menu_item_id,
    item_name,
    variant_name,
    unit_price,
    quantity,
    total_price
  )
  select
    v_order_id,
    (elem->>'menu_item_id')::uuid,
    elem->>'item_name',
    nullif(elem->>'variant_name', ''),
    (elem->>'unit_price')::numeric,
    (elem->>'quantity')::integer,
    (elem->>'total_price')::numeric
  from jsonb_array_elements(v_resolved_items) as elem;

  if v_settled then
    update orders
    set status = 'paid',
        fulfillment_status = 'completed',
        payment_method = v_pm,
        amount_received = v_amount_received,
        closed_at = now(),
        updated_at = now()
    where id = v_order_id;
  end if;

  return (
    select to_jsonb(o) || jsonb_build_object(
      'customer', case when c.id is not null then to_jsonb(c) else null end,
      'order_items', coalesce((
        select jsonb_agg(to_jsonb(oi) order by oi.created_at asc)
        from order_items oi
        where oi.order_id = o.id
      ), '[]'::jsonb)
    )
    from orders o
    left join customers c on c.id = o.customer_id
    where o.id = v_order_id
  );
end;
$$;

revoke all on function public.save_pos_order(uuid, text, text, text, text, numeric, text, numeric, jsonb) from public, anon;
grant execute on function public.save_pos_order(uuid, text, text, text, text, numeric, text, numeric, jsonb) to authenticated;

-- 5. Harden `update_settled_invoice` with server-side pricing & totals ------

create or replace function public.update_settled_invoice(
  p_order_id uuid,
  p_customer_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_table_name text,
  p_payment_method text,
  p_discount_type text,
  p_discount_value numeric,
  p_subtotal numeric,
  p_discount_amount numeric,
  p_tax_amount numeric,
  p_total_amount numeric,
  p_amount_received numeric,
  p_items jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing orders%rowtype;
  v_item jsonb;
  v_menu_id uuid;
  v_variant_name text;
  v_item_name text;
  v_qty integer;
  v_menu_row menu_items%rowtype;
  v_variant_price numeric;
  v_unit_price numeric;
  v_line_total numeric;
  v_resolved_items jsonb := '[]'::jsonb;
  v_subtotal numeric := 0;
  v_tax_rate numeric := 0.05;
  v_discount_type text;
  v_discount_val numeric;
  v_discount_amount numeric := 0;
  v_taxable numeric := 0;
  v_tax_amount numeric := 0;
  v_total_amount numeric := 0;
  v_pm text;
  v_amount_received numeric := p_amount_received;
  v_split_matches text[];
  v_split_cash numeric;
  v_split_upi numeric;
begin
  if auth.uid() is null or not is_active_staff() then
    raise exception 'Active staff session required';
  end if;

  if not app_can('invoice.edit') then
    raise exception 'Only the owner or an authorized staff member can edit settled invoices.';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'An invoice must have at least one item.';
  end if;

  select * into v_existing from orders where id = p_order_id for update;
  if not found then
    raise exception 'Order not found';
  end if;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_qty := greatest(1, least(999, coalesce((v_item->>'quantity')::integer, 1)));
    v_menu_id := nullif(trim(coalesce(v_item->>'menu_item_id', '')), '')::uuid;
    v_variant_name := nullif(trim(coalesce(v_item->>'variant_name', '')), '');
    v_item_name := coalesce(nullif(trim(coalesce(v_item->>'item_name', '')), ''), 'Item');

    if v_menu_id is not null then
      select * into v_menu_row from menu_items where id = v_menu_id;
      if found then
        v_item_name := v_menu_row.name;
        if v_variant_name is not null then
          select mv.price into v_variant_price
          from menu_item_variants mv
          where mv.menu_item_id = v_menu_id and mv.name = v_variant_name
          limit 1;
          if found then
            v_unit_price := round(v_variant_price::numeric, 2);
          else
            -- Historical variant price preserved only if this exact line already existed on the invoice.
            select oi.unit_price into v_unit_price
            from order_items oi
            where oi.order_id = p_order_id and oi.menu_item_id = v_menu_id and coalesce(oi.variant_name, '') = v_variant_name
            limit 1;
            if not found then
              raise exception 'Variant "%" for "%" not found.', v_variant_name, v_menu_row.name;
            end if;
          end if;
        else
          v_unit_price := round(v_menu_row.price::numeric, 2);
        end if;
      else
        -- Deleted menu item: only preserve existing unit price already on this invoice.
        select oi.unit_price into v_unit_price
        from order_items oi
        where oi.order_id = p_order_id and oi.menu_item_id = v_menu_id
        limit 1;
        if not found then
          raise exception 'Referenced menu item % not found.', v_menu_id;
        end if;
      end if;
    else
      -- Ad-hoc/unlinked legacy item: preserve existing invoice line price, never arbitrary new client prices.
      select oi.unit_price into v_unit_price
      from order_items oi
      where oi.order_id = p_order_id
        and oi.item_name = v_item_name
        and coalesce(oi.variant_name, '') = coalesce(v_variant_name, '')
      limit 1;
      if not found then
        raise exception 'Each newly added invoice item must reference a menu item.';
      end if;
    end if;

    v_unit_price := round(v_unit_price, 2);
    v_line_total := round(v_unit_price * v_qty, 2);
    v_subtotal := round(v_subtotal + v_line_total, 2);

    v_resolved_items := v_resolved_items || jsonb_build_array(
      jsonb_build_object(
        'menu_item_id', v_menu_id,
        'item_name', v_item_name,
        'variant_name', v_variant_name,
        'unit_price', v_unit_price,
        'quantity', v_qty,
        'total_price', v_line_total
      )
    );
  end loop;

  select coalesce(taxrate, 0.05) into v_tax_rate from shop_settings order by created_at asc limit 1;
  v_tax_rate := greatest(0, coalesce(v_tax_rate, 0.05));
  v_discount_type := case when lower(coalesce(p_discount_type, 'flat')) = 'percent' then 'percent' else 'flat' end;
  v_discount_val := greatest(0, coalesce(p_discount_value, 0));

  if v_discount_type = 'percent' then
    v_discount_amount := round(v_subtotal * (least(100, v_discount_val) / 100.0), 2);
  else
    v_discount_amount := round(least(v_subtotal, v_discount_val), 2);
  end if;

  v_taxable := round(greatest(0, v_subtotal - v_discount_amount), 2);
  v_tax_amount := round(v_taxable * v_tax_rate, 2);
  v_total_amount := round(v_taxable + v_tax_amount, 2);

  v_pm := nullif(trim(coalesce(p_payment_method, '')), '');
  if v_pm is not null then
    v_split_matches := regexp_match(v_pm, '^SPLIT \(CASH ([0-9]+(?:\.[0-9]+)?) \+ UPI ([0-9]+(?:\.[0-9]+)?)\)$');
    if v_split_matches is not null then
      v_split_cash := round(v_split_matches[1]::numeric, 2);
      v_split_upi := round(v_split_matches[2]::numeric, 2);
      if v_split_cash <= 0 or v_split_upi <= 0 or abs((v_split_cash + v_split_upi) - v_total_amount) > 0.02 then
        raise exception 'Split payment amounts (% + %) must match updated total (%).', v_split_cash, v_split_upi, v_total_amount;
      end if;
      v_pm := format('SPLIT (CASH %s + UPI %s)', to_char(v_split_cash, 'FM999999990.00'), to_char(v_split_upi, 'FM999999990.00'));
      v_amount_received := v_split_cash;
    elsif v_pm not in ('CASH', 'UPI', 'CARD') then
      raise exception 'Unsupported payment method: %', v_pm;
    end if;
  end if;

  delete from order_items where order_id = p_order_id;

  insert into order_items (
    order_id,
    menu_item_id,
    item_name,
    variant_name,
    unit_price,
    quantity,
    total_price
  )
  select
    p_order_id,
    nullif(elem->>'menu_item_id', '')::uuid,
    elem->>'item_name',
    nullif(elem->>'variant_name', ''),
    (elem->>'unit_price')::numeric,
    (elem->>'quantity')::integer,
    (elem->>'total_price')::numeric
  from jsonb_array_elements(v_resolved_items) as elem;

  update orders
  set customer_id = p_customer_id,
      customer_name = nullif(p_customer_name, ''),
      customer_phone = nullif(p_customer_phone, ''),
      table_name = nullif(p_table_name, ''),
      subtotal = v_subtotal,
      discount_type = v_discount_type,
      discount_value = v_discount_val,
      discount_amount = v_discount_amount,
      tax_amount = v_tax_amount,
      total_amount = v_total_amount,
      payment_method = v_pm,
      amount_received = v_amount_received,
      updated_at = now()
  where id = p_order_id;

  perform log_audit_event_internal(
    'invoice.edited',
    p_order_id,
    null,
    jsonb_build_object(
      'invoice_number', v_existing.invoice_number,
      'old_total', v_existing.total_amount,
      'new_total', v_total_amount,
      'payment_method', v_pm
    )
  );

  return p_order_id;
end;
$$;

revoke all on function public.update_settled_invoice(uuid, uuid, text, text, text, text, text, numeric, numeric, numeric, numeric, numeric, numeric, jsonb) from public, anon;
grant execute on function public.update_settled_invoice(uuid, uuid, text, text, text, text, text, numeric, numeric, numeric, numeric, numeric, numeric, jsonb) to authenticated;

commit;
