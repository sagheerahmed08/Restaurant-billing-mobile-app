-- Digitize / DigiDine — remove TOTP AAL2 requirement, keep invoice deletion
-- strictly owner-only, and allow the owner to grant per-user invoice edit
-- permission to Manager, Cashier, and Server accounts via Settings -> Users & Staff.
--
-- Run AFTER supabase_auth_hardening_migration.sql & supabase_perf_ledger_migration.sql.
-- Safe to re-run (idempotent).

begin;

-- 1. Per-staff settled-invoice edit toggle ------------------------------------

alter table staff
  add column if not exists can_edit_invoices boolean not null default false;

-- 2. Remove AAL2 gating from owner actions & honor can_edit_invoices ----------

create or replace function app_can(capability text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case app_role()
    when 'owner' then true
    when 'manager' then
      case
        when capability in ('staff.manage', 'staff.roles', 'invoice.delete') then false
        when capability = 'invoice.edit' then exists (
          select 1 from staff
          where id = auth.uid() and is_active = true and can_edit_invoices = true
        )
        else true
      end
    when 'cashier' then
      case
        when capability = 'invoice.edit' then exists (
          select 1 from staff
          where id = auth.uid() and is_active = true and can_edit_invoices = true
        )
        else capability in (
          'orders.take', 'orders.settle', 'orders.close_free', 'menu.manage',
          'customers.manage', 'invoice.void', 'reports.view', 'settings.access'
        )
      end
    when 'server' then
      case
        when capability = 'invoice.edit' then exists (
          select 1 from staff
          where id = auth.uid() and is_active = true and can_edit_invoices = true
        )
        else capability in ('orders.take', 'customers.manage', 'settings.access')
      end
    else false
  end;
$$;

-- 3. Staff management: active owner (no TOTP / AAL2 required) -----------------

drop policy if exists staff_manage on staff;
create policy staff_manage on staff
  for all
  using (is_owner())
  with check (is_owner());

-- 4. Orders delete: strictly owner-only for settled/cancelled orders ----------
-- (Active staff may still delete empty draft 'open' orders.)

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

-- 5. Update RPC error message to reflect owner / granted permission -----------

create or replace function update_settled_invoice(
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
    nullif(item->>'menu_item_id', '')::uuid,
    coalesce(item->>'item_name', ''),
    nullif(item->>'variant_name', ''),
    coalesce((item->>'unit_price')::numeric, 0),
    greatest(1, coalesce((item->>'quantity')::integer, 1)),
    coalesce((item->>'total_price')::numeric, 0)
  from jsonb_array_elements(p_items) as item;

  update orders
  set customer_id = p_customer_id,
      customer_name = nullif(p_customer_name, ''),
      customer_phone = nullif(p_customer_phone, ''),
      table_name = nullif(p_table_name, ''),
      subtotal = coalesce(p_subtotal, 0),
      discount_type = nullif(p_discount_type, ''),
      discount_value = coalesce(p_discount_value, 0),
      discount_amount = coalesce(p_discount_amount, 0),
      tax_amount = coalesce(p_tax_amount, 0),
      total_amount = coalesce(p_total_amount, 0),
      payment_method = p_payment_method,
      amount_received = p_amount_received,
      updated_at = now()
  where id = p_order_id;

  perform log_audit_event(
    'invoice.edited',
    p_order_id,
    null,
    jsonb_build_object(
      'invoice_number', v_existing.invoice_number,
      'old_total', v_existing.total_amount,
      'new_total', coalesce(p_total_amount, 0),
      'payment_method', p_payment_method
    )
  );

  return p_order_id;
end;
$$;

revoke all on function update_settled_invoice(uuid, uuid, text, text, text, text, text, numeric, numeric, numeric, numeric, numeric, numeric, jsonb) from public;
grant execute on function update_settled_invoice(uuid, uuid, text, text, text, text, text, numeric, numeric, numeric, numeric, numeric, numeric, jsonb) to authenticated;

commit;
