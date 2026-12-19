import { useState, useEffect, useCallback, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/components/ui/use-toast';
import { computeOrderTotals as computeTotals } from '@/lib/orderTotals';

const ORDER_ITEMS_SELECT = `
  id,
  menu_item_id,
  item_name,
  variant_name,
  unit_price,
  quantity,
  total_price,
  created_at
`;

// PostgREST reports an unknown column as 42703 from Postgres, or PGRST204 when
// its own schema cache has no such field.
const isMissingColumn = (error) =>
  error?.code === '42703' || error?.code === 'PGRST204' || /does not exist/i.test(error?.message || '');

const recomputeSubtotal = (items) => items.reduce((sum, i) => sum + i.total_price, 0);

// Sequential, never-reused invoice numbers come from a Postgres sequence so the
// allocation stays atomic under concurrent settlement. Databases that haven't
// had supabase_pos_migration.sql applied yet fall back to the old timestamp
// scheme rather than blocking the sale.
const nextInvoiceNumber = async () => {
  const { data, error } = await supabase.rpc('next_invoice_number');
  if (error || !data) return `INV-${Date.now()}`;
  return data;
};

const upsertCustomer = async (name, phone) => {
  if (!phone) return null;
  const { data: existing, error: fetchError } = await supabase
    .from('customers')
    .select('id')
    .eq('phone', phone)
    .limit(1);
  if (fetchError) throw fetchError;

  if (existing && existing.length > 0) {
    await supabase.from('customers').update({ name, updated_at: new Date().toISOString() }).eq('id', existing[0].id);
    return existing[0].id;
  }
  const { data: created, error: insertError } = await supabase
    .from('customers')
    .insert({ name, phone })
    .select('id')
    .single();
  if (insertError) throw insertError;
  return created.id;
};

export const useTableOrder = (tableId, tableName) => {
  const [order, setOrder] = useState(null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const hasLoaded = useRef(false);

  const invalidateLivePos = useCallback((includeReports = false) => {
    queryClient.invalidateQueries({ queryKey: ['tables'] });
    queryClient.invalidateQueries({ queryKey: ['dashboardStats'] });
    if (includeReports) queryClient.invalidateQueries({ queryKey: ['reports'] });
  }, [queryClient]);

  useEffect(() => {
    hasLoaded.current = false;
  }, [tableId]);

  const fetchOrder = useCallback(async () => {
    if (!tableId) return;
    if (!hasLoaded.current) setLoading(true);
    try {
      /*
        A table should only ever have one open order, but maybeSingle() turns a
        second one into "JSON object requested, multiple (or no) rows returned"
        and the whole screen becomes unusable -- the staff cannot even see the
        order, let alone settle it. Read the list instead and take the oldest,
        which is the one the kitchen has been cooking against.
      */
      const { data: openOrders, error } = await supabase
        .from('orders')
        .select('*')
        .eq('table_id', tableId)
        .eq('status', 'open')
        .order('created_at', { ascending: true });
      if (error) throw error;

      const openOrder = openOrders?.[0] ?? null;

      // Clear up the duplicates that are empty -- those are stray drafts from a
      // race, and nothing is lost by removing them. Any duplicate that actually
      // holds items is left alone: silently deleting someone's food is worse
      // than the oddity of a spare row.
      if (openOrders && openOrders.length > 1) {
        for (const extra of openOrders.slice(1)) {
          const { count } = await supabase
            .from('order_items')
            .select('id', { count: 'exact', head: true })
            .eq('order_id', extra.id);
          if (count === 0) await supabase.from('orders').delete().eq('id', extra.id);
        }
      }

      if (openOrder) {
        const { data: orderItems, error: itemsError } = await supabase
          .from('order_items')
          .select(ORDER_ITEMS_SELECT)
          .eq('order_id', openOrder.id)
          .order('created_at', { ascending: true });
        if (itemsError) throw itemsError;
        setOrder(openOrder);
        setItems(orderItems || []);
      } else {
        setOrder(null);
        setItems([]);
      }
    } catch (error) {
      toast({ title: 'Error', description: 'Failed to load order: ' + error.message, variant: 'destructive' });
    } finally {
      hasLoaded.current = true;
      setLoading(false);
    }
  }, [tableId, toast]);

  useEffect(() => {
    fetchOrder();
    if (!tableId) return;
    const channel = supabase
      .channel(`table_order_${tableId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'order_items' }, fetchOrder)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `table_id=eq.${tableId}` }, fetchOrder)
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [tableId, fetchOrder]);

  const ensureOpenOrder = useCallback(async () => {
    if (order) return order;
    const { data: newOrder, error } = await supabase
      .from('orders')
      .insert({ table_id: tableId, table_name: tableName, status: 'open' })
      .select()
      .single();
    if (error) throw error;
    await supabase.from('restaurant_tables').update({ status: 'occupied' }).eq('id', tableId);
    invalidateLivePos();
    setOrder(newOrder);
    return newOrder;
  }, [order, tableId, tableName, invalidateLivePos]);

  const performAddItem = async (menuItem, variant, quantity = 1) => {
    try {
      const currentOrder = await ensureOpenOrder();
      const unitPrice = variant ? variant.price : menuItem.price;
      const variantName = variant ? variant.name : null;

      // Adding the same item again should raise the quantity of the line that
      // is already there, not stack a second identical row.
      //
      // The match includes unit_price on purpose: if the menu price changed
      // while this tab was open, the cheaper and dearer helpings are genuinely
      // different lines and merging them would misprice the bill.
      //
      // Read from the database rather than the local `items` state so a line
      // added on another device still merges.
      let existingQuery = supabase
        .from('order_items')
        .select('id, quantity')
        .eq('order_id', currentOrder.id)
        .eq('menu_item_id', menuItem.id)
        .eq('unit_price', unitPrice);
      existingQuery = variantName === null
        ? existingQuery.is('variant_name', null)
        : existingQuery.eq('variant_name', variantName);

      const { data: existing, error: lookupError } = await existingQuery.limit(1);
      if (lookupError) throw lookupError;

      if (existing && existing.length > 0) {
        const line = existing[0];
        const newQuantity = line.quantity + quantity;
        const { error: bumpError } = await supabase
          .from('order_items')
          .update({ quantity: newQuantity, total_price: unitPrice * newQuantity })
          .eq('id', line.id);
        if (bumpError) throw bumpError;
      } else {
        const { error } = await supabase.from('order_items').insert({
          order_id: currentOrder.id,
          menu_item_id: menuItem.id,
          item_name: menuItem.name,
          variant_name: variantName,
          unit_price: unitPrice,
          quantity,
          total_price: unitPrice * quantity,
        });
        if (error) throw error;
      }

      const { data: refreshedItems, error: refreshError } = await supabase
        .from('order_items')
        .select(ORDER_ITEMS_SELECT)
        .eq('order_id', currentOrder.id)
        .order('created_at', { ascending: true });
      if (refreshError) throw refreshError;
      const { error: subtotalError } = await supabase
        .from('orders')
        .update({ subtotal: recomputeSubtotal(refreshedItems || []) })
        .eq('id', currentOrder.id);
      if (subtotalError) throw subtotalError;
      invalidateLivePos();
      await fetchOrder();
    } catch (error) {
      toast({ title: 'Error', description: 'Failed to add item: ' + error.message, variant: 'destructive' });
    }
  };

  // Staff tap fast. Two adds racing each other would both look up the line
  // before either had written one, and insert a duplicate anyway — so run them
  // one after another rather than in parallel.
  const addQueue = useRef(Promise.resolve());
  const addItem = (menuItem, variant, quantity = 1) => {
    addQueue.current = addQueue.current
      .catch(() => {})
      .then(() => performAddItem(menuItem, variant, quantity));
    return addQueue.current;
  };

  /*
    An order with nothing in it is not an order. Taking the last item off used
    to leave the row open and the table showing "Occupied — ₹0.00": nothing to
    settle, nothing to cook, and a table the floor believes is taken.

    The row is deleted rather than cancelled because it never became a record
    of anything -- no items, no payment. The RLS delete policy allows exactly
    this case (an open order with no line items) for any role, so a server
    clearing their own mistake does not need an owner.
  */
  const discardIfEmpty = async (remaining) => {
    if (!order || (remaining || []).length > 0) return false;
    const { error } = await supabase.from('orders').delete().eq('id', order.id);
    if (error) {
      // Leave the order be; the table stays occupied, which is recoverable.
      toast({ title: 'Couldn’t clear the table', description: error.message, variant: 'destructive' });
      return false;
    }
    if (tableId) await supabase.from('restaurant_tables').update({ status: 'free' }).eq('id', tableId);
    invalidateLivePos();
    setOrder(null);
    setItems([]);
    return true;
  };

  const updateItemQuantity = async (orderItemId, newQuantity) => {
    if (!order) return;
    try {
      if (newQuantity < 1) {
        await removeItem(orderItemId);
        return;
      }
      const item = items.find((i) => i.id === orderItemId);
      if (!item) return;
      const { error } = await supabase
        .from('order_items')
        .update({ quantity: newQuantity, total_price: item.unit_price * newQuantity })
        .eq('id', orderItemId);
      if (error) throw error;

      const { data: refreshedItems, error: refreshError } = await supabase
        .from('order_items')
        .select(ORDER_ITEMS_SELECT)
        .eq('order_id', order.id)
        .order('created_at', { ascending: true });
      if (refreshError) throw refreshError;
      if (await discardIfEmpty(refreshedItems)) return;
      const { error: subtotalError } = await supabase
        .from('orders')
        .update({ subtotal: recomputeSubtotal(refreshedItems || []) })
        .eq('id', order.id);
      if (subtotalError) throw subtotalError;
      invalidateLivePos();
      await fetchOrder();
    } catch (error) {
      toast({ title: 'Error', description: 'Failed to update item: ' + error.message, variant: 'destructive' });
    }
  };

  const removeItem = async (orderItemId) => {
    if (!order) return;
    try {
      const { error } = await supabase.from('order_items').delete().eq('id', orderItemId);
      if (error) throw error;

      const { data: refreshedItems, error: refreshError } = await supabase
        .from('order_items')
        .select(ORDER_ITEMS_SELECT)
        .eq('order_id', order.id)
        .order('created_at', { ascending: true });
      if (refreshError) throw refreshError;
      if (await discardIfEmpty(refreshedItems)) return;
      const { error: subtotalError } = await supabase
        .from('orders')
        .update({ subtotal: recomputeSubtotal(refreshedItems || []) })
        .eq('id', order.id);
      if (subtotalError) throw subtotalError;
      invalidateLivePos();
      await fetchOrder();
    } catch (error) {
      toast({ title: 'Error', description: 'Failed to remove item: ' + error.message, variant: 'destructive' });
    }
  };

  const requestBill = async () => {
    if (!tableId) return;
    const { error } = await supabase.from('restaurant_tables').update({ status: 'bill_requested' }).eq('id', tableId);
    if (error) {
      toast({ title: 'Error', description: 'Couldn’t request bill: ' + error.message, variant: 'destructive' });
    } else {
      invalidateLivePos();
    }
  };

  // Withdraw a request made by mistake. The table still has an open order, so it
  // goes back to occupied rather than free. The dashboard alert is derived from
  // this status, so it clears itself on every terminal.
  const cancelBillRequest = async () => {
    if (!tableId) return;
    const { error } = await supabase.from('restaurant_tables').update({ status: 'occupied' }).eq('id', tableId);
    if (error) {
      toast({ title: 'Error', description: 'Couldn’t cancel bill request: ' + error.message, variant: 'destructive' });
    } else {
      invalidateLivePos();
    }
  };

  /*
    Close an order without taking payment — a walk-out, a duplicate, a table
    laid by mistake.

    The row is marked cancelled rather than deleted: an order that existed and
    was abandoned is a thing that happened, and the kitchen may already have
    cooked against it. Every screen that shows live work filters on
    status = 'open', so cancelling drops it out of the tables grid, the
    takeaway queue and this table's own lookup without any of them needing to
    know about it, while the day's history keeps the record.

    The status guard makes a bill that someone else just settled unclosable,
    rather than quietly discarding a completed sale.
  */
  const closeOrder = async () => {
    if (!order) return false;
    const { data, error } = await supabase
      .from('orders')
      .update({
        status: 'cancelled',
        fulfillment_status: 'cancelled',
        closed_at: new Date().toISOString(),
      })
      .eq('id', order.id)
      .eq('status', 'open')
      .select('id');
    if (error) {
      toast({ title: 'Error', description: 'Failed to close the order: ' + error.message, variant: 'destructive' });
      return false;
    }
    if ((data || []).length === 0) {
      toast({
        title: 'Already settled',
        description: 'This bill was closed on another device.',
        variant: 'destructive',
      });
      await fetchOrder();
      return false;
    }
    if (tableId) {
      await supabase.from('restaurant_tables').update({ status: 'free' }).eq('id', tableId);
    }
    invalidateLivePos(true);
    setOrder(null);
    setItems([]);
    return true;
  };

  const settleOrder = async ({ paymentMethod, amountReceived, customerName, customerPhone, discountType, discountValue, taxRate }) => {
    if (!order) return null;
    try {
      const { subtotal, discountAmount, taxAmount, totalAmount } = computeTotals(items, { discountType, discountValue, taxRate });
      const invoiceNumber = await nextInvoiceNumber();

      let customerId = null;
      if (customerPhone) {
        customerId = await upsertCustomer(customerName || 'Guest', customerPhone);
      }

      const payload = {
        status: 'paid',
        customer_id: customerId,
        customer_name: customerName || null,
        customer_phone: customerPhone || null,
        subtotal,
        discount_type: discountType || null,
        discount_value: discountValue || 0,
        discount_amount: discountAmount,
        tax_amount: taxAmount,
        total_amount: totalAmount,
        payment_method: paymentMethod,
        invoice_number: invoiceNumber,
        closed_at: new Date().toISOString(),
        amount_received: amountReceived ?? totalAmount,
        fulfillment_status: 'completed',
      };

      // The status guard rides along in the update itself, so two terminals
      // settling the same table can't both succeed: the second matches no row
      // instead of overwriting the first cashier's payment record. maybeSingle
      // is what makes "no row" a null rather than an error.
      const settle = (body) => supabase
        .from('orders').update(body).eq('id', order.id).eq('status', 'open').select().maybeSingle();

      let { data: settled, error } = await settle(payload);
      if (error && isMissingColumn(error)) {
        // Database predates supabase_pos_migration.sql — drop the new fields so
        // the sale still completes rather than stranding an open table.
        const { amount_received, fulfillment_status, ...legacy } = payload;
        ({ data: settled, error } = await settle(legacy));
      }
      if (error) throw error;
      if (!settled) {
        toast({
          title: 'Already settled',
          description: 'This bill was closed on another device. Reloading it now.',
          variant: 'destructive',
        });
        await fetchOrder();
        return null;
      }

      await supabase.from('restaurant_tables').update({ status: 'free' }).eq('id', tableId);

      invalidateLivePos(true);
      setOrder(null);
      setItems([]);
      return { ...settled, items, customerId };
    } catch (error) {
      toast({ title: 'Error', description: 'Failed to settle bill: ' + error.message, variant: 'destructive' });
      return null;
    }
  };

  return { order, items, loading, fetchOrder, addItem, updateItemQuantity, removeItem, settleOrder, requestBill, cancelBillRequest, closeOrder };
};

/**
 * Takeaway orders are built at the counter rather than accumulated on a table,
 * so the cart lives in component state and is written once here. Totals,
 * customer upsert and invoice numbering are shared with the dine-in path above
 * so both produce identical records.
 *
 * `payment` null sends the order to the kitchen unpaid; passing
 * { paymentMethod, amountReceived } settles it in the same write.
 */
export const useTakeawayOrder = () => {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const createOrder = async ({
    items, customerName, customerPhone, discountType, discountValue, taxRate, payment,
  }) => {
    if (!items.length) return null;
    try {
      const { subtotal, discountAmount, taxAmount, totalAmount } = computeTotals(items, {
        discountType, discountValue, taxRate,
      });

      let customerId = null;
      if (customerPhone) customerId = await upsertCustomer(customerName || 'Walk-in customer', customerPhone);

      const invoiceNumber = await nextInvoiceNumber();
      const settled = Boolean(payment);

      const payload = {
        order_type: 'takeaway',
        status: settled ? 'paid' : 'open',
        fulfillment_status: settled ? 'completed' : 'pending',
        invoice_number: invoiceNumber,
        customer_id: customerId,
        customer_name: customerName || 'Walk-in customer',
        customer_phone: customerPhone || null,
        subtotal,
        discount_type: discountType || null,
        discount_value: discountValue || 0,
        discount_amount: discountAmount,
        tax_amount: taxAmount,
        total_amount: totalAmount,
        payment_method: settled ? payment.paymentMethod : null,
        amount_received: settled ? payment.amountReceived : null,
        closed_at: settled ? new Date().toISOString() : null,
      };

      const { data: order, error: orderError } = await supabase
        .from('orders').insert(payload).select().single();
      if (orderError) throw orderError;

      const { error: itemsError } = await supabase.from('order_items').insert(
        items.map((item) => ({
          order_id: order.id,
          menu_item_id: item.menu_item_id || null,
          item_name: item.item_name,
          variant_name: item.variant_name || null,
          unit_price: item.unit_price,
          quantity: item.quantity,
          total_price: item.total_price,
        }))
      );
      if (itemsError) {
        // Never leave a total with nothing behind it.
        await supabase.from('orders').delete().eq('id', order.id);
        throw itemsError;
      }

      queryClient.invalidateQueries({ queryKey: ['takeawayQueue'] });
      queryClient.invalidateQueries({ queryKey: ['dashboardStats'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      return { ...order, items };
    } catch (error) {
      toast({ title: 'Couldn’t create order', description: error.message, variant: 'destructive' });
      return null;
    }
  };

  return { createOrder };
};

const ORDER_DETAILS_SELECT = `
  id,
  table_name,
  order_type,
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
  whatsapp_status,
  status,
  created_at,
  closed_at,
  updated_at,
  order_items (
    id,
    menu_item_id,
    item_name,
    variant_name,
    unit_price,
    quantity,
    total_price
  )
`;

export const useOrderHistory = () => {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();

  const fetchOrders = useCallback(async ({ startDate, endDate } = {}) => {
    setLoading(true);
    try {
      let query = supabase
        .from('orders')
        .select(ORDER_DETAILS_SELECT)
        .eq('status', 'paid')
        .order('closed_at', { ascending: false });

      if (startDate) query = query.gte('closed_at', startDate.toISOString());
      if (endDate) query = query.lte('closed_at', endDate.toISOString());

      const { data, error } = await query;
      if (error) throw error;
      setOrders(data || []);
      return data || [];
    } catch (error) {
      toast({ title: 'Error', description: 'Failed to load orders: ' + error.message, variant: 'destructive' });
      setOrders([]);
      return [];
    } finally {
      setLoading(false);
    }
  }, [toast]);

  const getOrderByInvoiceNumber = useCallback(async (invoiceNumber) => {
    const { data, error } = await supabase
      .from('orders')
      .select(ORDER_DETAILS_SELECT)
      .eq('invoice_number', invoiceNumber)
      .maybeSingle();
    if (error) {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
      return null;
    }
    return data;
  }, [toast]);

  return { orders, loading, fetchOrders, getOrderByInvoiceNumber };
};

export const useOrderEdit = () => {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const updateSettledOrder = async (
    orderId,
    { customerName, customerPhone, tableName, paymentMethod, discountType, discountValue, taxRate, items, previousAmountReceived }
  ) => {
    try {
      const { subtotal, discountAmount, taxAmount, totalAmount } = computeTotals(items, { discountType, discountValue, taxRate });

      let customerId = null;
      if (customerPhone) {
        customerId = await upsertCustomer(customerName || 'Guest', customerPhone);
      }

      const reconciledReceived = paymentMethod === 'CASH' && Number(previousAmountReceived) >= totalAmount
        ? Number(previousAmountReceived)
        : totalAmount;

      const serializedItems = items.map((item) => ({
        menu_item_id: item.menu_item_id || null,
        item_name: item.item_name,
        variant_name: item.variant_name || null,
        unit_price: item.unit_price,
        quantity: item.quantity,
        total_price: item.total_price,
      }));

      // Prefer the atomic Postgres RPC (deletes + re-inserts items, updates
      // totals, and logs audit_log in one transaction). Fall back only if the
      // SQL migration has not been applied on the connected project yet.
      const { error: rpcError } = await supabase.rpc('update_settled_invoice', {
        p_order_id: orderId,
        p_customer_id: customerId,
        p_customer_name: customerName || null,
        p_customer_phone: customerPhone || null,
        p_table_name: tableName || null,
        p_payment_method: paymentMethod,
        p_discount_type: discountType || null,
        p_discount_value: discountValue || 0,
        p_subtotal: subtotal,
        p_discount_amount: discountAmount,
        p_tax_amount: taxAmount,
        p_total_amount: totalAmount,
        p_amount_received: reconciledReceived,
        p_items: serializedItems,
      });

      const rpcMissing = rpcError && (
        rpcError.code === 'PGRST202'
        || rpcError.code === '42883'
        || /Could not find the function/i.test(rpcError.message || '')
      );

      if (rpcError && !rpcMissing) {
        throw rpcError;
      }

      if (rpcMissing) {
        const { error: deleteError } = await supabase.from('order_items').delete().eq('order_id', orderId);
        if (deleteError) throw deleteError;

        if (serializedItems.length > 0) {
          const { error: insertError } = await supabase.from('order_items').insert(
            serializedItems.map((item) => ({ order_id: orderId, ...item }))
          );
          if (insertError) throw insertError;
        }

        const updatePayload = {
          customer_id: customerId,
          customer_name: customerName || null,
          customer_phone: customerPhone || null,
          table_name: tableName || null,
          subtotal,
          discount_type: discountType || null,
          discount_value: discountValue || 0,
          discount_amount: discountAmount,
          tax_amount: taxAmount,
          total_amount: totalAmount,
          payment_method: paymentMethod,
          amount_received: reconciledReceived,
          updated_at: new Date().toISOString(),
        };

        let { error: updateError } = await supabase
          .from('orders')
          .update(updatePayload)
          .eq('id', orderId);

        if (updateError && isMissingColumn(updateError)) {
          const { amount_received: _omit, ...legacy } = updatePayload;
          ({ error: updateError } = await supabase.from('orders').update(legacy).eq('id', orderId));
        }
        if (updateError) throw updateError;

        Promise.resolve(
          supabase.rpc('log_audit_event', {
            p_event_type: 'invoice.edited',
            p_target_id: orderId,
            p_metadata: { new_total: totalAmount, payment_method: paymentMethod },
          })
        ).catch(() => {});
      }

      const { data: updated, error: fetchError } = await supabase
        .from('orders')
        .select(ORDER_DETAILS_SELECT)
        .eq('id', orderId)
        .single();
      if (fetchError) throw fetchError;

      queryClient.invalidateQueries({ queryKey: ['reports'] });
      queryClient.invalidateQueries({ queryKey: ['dashboardStats'] });
      return updated;
    } catch (error) {
      toast({ title: 'Error', description: 'Failed to update invoice: ' + error.message, variant: 'destructive' });
      return null;
    }
  };

  return { updateSettledOrder };
};
