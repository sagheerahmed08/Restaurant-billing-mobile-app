-- Digitize POS — composite performance indexes & atomic invoice edit RPC.
--
-- Run order: run AFTER supabase_auth_hardening_migration.sql.
-- Safe to re-run (idempotent).

begin;

-- 1. Composite indexes for hot POS, Dashboard, Reports, and Order History queries --

create index if not exists idx_orders_status_closed_at
  on orders (status, closed_at desc);

create index if not exists idx_orders_open_table_id
  on orders (table_id, created_at asc)
  where status = 'open';

create index if not exists idx_orders_created_at_desc
  on orders (created_at desc);

create index if not exists idx_orders_type_status_created
  on orders (order_type, status, created_at desc);

create index if not exists idx_order_items_order_id
  on order_items (order_id);

-- 2. Require AAL2 (owner + verified 2FA) for deleting settled/cancelled orders -----

drop policy if exists orders_delete on orders;
create policy orders_delete on orders
  for delete using (
    (is_owner() and is_aal2())
    or (
      is_active_staff()
      and status = 'open'
      and not exists (select 1 from order_items oi where oi.order_id = orders.id)
    )
  );

-- 3. Atomic settled-invoice edit RPC (single transaction + audit log) ---------------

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
    raise exception 'Owner account with verified 2FA (AAL2) is required to edit invoices.';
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
