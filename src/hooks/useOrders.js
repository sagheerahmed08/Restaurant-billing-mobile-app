import { useState, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/components/ui/use-toast';
import { computeOrderTotals as computeTotals } from '@/lib/orderTotals';

// PostgREST reports an unknown column as 42703 from Postgres, or PGRST204 when
// its own schema cache has no such field.
const isMissingColumn = (error) =>
  error?.code === '42703' || error?.code === 'PGRST204' || /does not exist/i.test(error?.message || '');

const isMissingRpc = (error) =>
  Boolean(error && (
    error.code === 'PGRST202'
    || error.code === '42883'
    || /Could not find the function/i.test(error.message || '')
  ));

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

/**
 * Shared order creation hook for both Dine In and Take Away.
 *
 * `payment` null sends the order to the kitchen unpaid; passing
 * { paymentMethod, amountReceived } settles it straight away: the order is
 * inserted open, its items added, then it is updated to paid.
 */
export const useCounterOrder = (orderType = 'takeaway') => {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const saveOrderViaRpc = async ({
    orderId = null,
    items,
    customerName,
    customerPhone,
    discountType,
    discountValue,
    payment,
  }) => {
    const rpcItems = items.map((item) => ({
      menu_item_id: item.menu_item_id || null,
      item_name: item.item_name,
      variant_name: item.variant_name || null,
      quantity: item.quantity,
    }));

    const { data, error } = await supabase.rpc('save_pos_order', {
      p_order_id: orderId,
      p_order_type: orderType,
      p_customer_name: customerName || null,
      p_customer_phone: customerPhone || null,
      p_discount_type: discountType || 'flat',
      p_discount_value: Number(discountValue) || 0,
      p_payment_method: payment?.paymentMethod || null,
      p_amount_received: payment?.amountReceived ?? null,
      p_items: rpcItems,
    });

    if (isMissingRpc(error)) return null;
    if (error) throw error;

    queryClient.invalidateQueries({ queryKey: ['orderQueue'] });
    queryClient.invalidateQueries({ queryKey: ['dashboardStats'] });
    queryClient.invalidateQueries({ queryKey: ['reports'] });
    return { ...data, items: data?.order_items || items };
  };

  const createOrder = async ({
    items, customerName, customerPhone, discountType, discountValue, taxRate, payment,
  }) => {
    if (!items.length) return null;
    try {
      const atomicOrder = await saveOrderViaRpc({
        orderId: null,
        items,
        customerName,
        customerPhone,
        discountType,
        discountValue,
        payment,
      });
      if (atomicOrder) return atomicOrder;

      const { subtotal, discountAmount, taxAmount, totalAmount } = computeTotals(items, {
        discountType, discountValue, taxRate,
      });

      const defaultCustomer = orderType === 'dine_in' ? 'Dine-in guest' : 'Walk-in customer';
      let customerId = null;
      if (customerPhone) customerId = await upsertCustomer(customerName || defaultCustomer, customerPhone);

      const invoiceNumber = await nextInvoiceNumber();
      const settled = Boolean(payment);

      // Always insert the order as open first, even when settling now. The
      // order_items RLS policy only lets non-owner staff add lines to an order
      // that is not yet 'paid', so a paid-on-insert order rejected its own
      // items. Items go in while it is open; payment is applied afterwards.
      const payload = {
        order_type: orderType,
        status: 'open',
        fulfillment_status: 'pending',
        invoice_number: invoiceNumber,
        customer_id: customerId,
        customer_name: customerName || defaultCustomer,
        customer_phone: customerPhone || null,
        subtotal,
        discount_type: discountType || null,
        discount_value: discountValue || 0,
        discount_amount: discountAmount,
        tax_amount: taxAmount,
        total_amount: totalAmount,
        payment_method: null,
        amount_received: null,
        closed_at: null,
      };

      const { data: openOrder, error: orderError } = await supabase
        .from('orders').insert(payload).select().single();
      if (orderError) throw orderError;
      let order = openOrder;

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
        // Never leave a total with nothing behind it. The order is still open
        // with no items, which staff are allowed to delete.
        await supabase.from('orders').delete().eq('id', order.id);
        throw itemsError;
      }

      if (settled) {
        const { data: paidOrder, error: settleError } = await supabase
          .from('orders')
          .update({
            status: 'paid',
            fulfillment_status: 'completed',
            payment_method: payment.paymentMethod,
            amount_received: payment.amountReceived,
            closed_at: new Date().toISOString(),
          })
          .eq('id', order.id)
          .select()
          .single();
        if (settleError) {
          // Payment wasn't recorded: undo the whole sale rather than leave an
          // unpaid order the cashier believes was settled. Lines first, since
          // staff may only delete an open order that has none.
          await supabase.from('order_items').delete().eq('order_id', order.id);
          await supabase.from('orders').delete().eq('id', order.id);
          throw settleError;
        }
        order = paidOrder;
      }

      queryClient.invalidateQueries({ queryKey: ['orderQueue'] });
      queryClient.invalidateQueries({ queryKey: ['dashboardStats'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      return { ...order, items };
    } catch (error) {
      toast({ title: 'Couldn’t create order', description: error.message, variant: 'destructive' });
      return null;
    }
  };

  /**
   * Save an order that is already in the queue (sent to the kitchen earlier),
   * after staff opened it on the order screen and maybe changed its lines.
   *
   * The order stays open while its lines are replaced, because staff may only
   * change lines on an order that isn't paid. Then the totals are saved and,
   * with `payment`, it is marked paid in the same update. Without payment it
   * stays open in the queue with the new lines (Send to kitchen).
   */
  const updateQueuedOrder = async ({
    orderId, items, customerName, customerPhone, discountType, discountValue, taxRate, payment,
  }) => {
    if (!orderId || !items.length) return null;
    try {
      const atomicOrder = await saveOrderViaRpc({
        orderId,
        items,
        customerName,
        customerPhone,
        discountType,
        discountValue,
        payment,
      });
      if (atomicOrder) return atomicOrder;

      const { subtotal, discountAmount, taxAmount, totalAmount } = computeTotals(items, {
        discountType, discountValue, taxRate,
      });

      const defaultCustomer = orderType === 'dine_in' ? 'Dine-in guest' : 'Walk-in customer';
      let customerId = null;
      if (customerPhone) customerId = await upsertCustomer(customerName || defaultCustomer, customerPhone);

      // Someone may have settled or closed it on another device meanwhile.
      const { data: current, error: readError } = await supabase
        .from('orders').select('id, status, invoice_number').eq('id', orderId).single();
      if (readError) throw readError;
      if (current.status !== 'open') {
        throw new Error(`${current.invoice_number || 'This order'} is no longer open. It may have been settled on another device.`);
      }

      const { error: deleteError } = await supabase.from('order_items').delete().eq('order_id', orderId);
      if (deleteError) throw deleteError;
      const { error: itemsError } = await supabase.from('order_items').insert(
        items.map((item) => ({
          order_id: orderId,
          menu_item_id: item.menu_item_id || null,
          item_name: item.item_name,
          variant_name: item.variant_name || null,
          unit_price: item.unit_price,
          quantity: item.quantity,
          total_price: item.total_price,
        }))
      );
      if (itemsError) throw itemsError;

      const update = {
        customer_id: customerId,
        customer_name: customerName || defaultCustomer,
        customer_phone: customerPhone || null,
        subtotal,
        discount_type: discountType || null,
        discount_value: discountValue || 0,
        discount_amount: discountAmount,
        tax_amount: taxAmount,
        total_amount: totalAmount,
      };
      if (payment) {
        Object.assign(update, {
          status: 'paid',
          fulfillment_status: 'completed',
          payment_method: payment.paymentMethod,
          amount_received: payment.amountReceived,
          closed_at: new Date().toISOString(),
        });
      }

      const { data: order, error: updateError } = await supabase
        .from('orders').update(update).eq('id', orderId).eq('status', 'open').select().single();
      if (updateError) throw updateError;

      queryClient.invalidateQueries({ queryKey: ['orderQueue'] });
      queryClient.invalidateQueries({ queryKey: ['dashboardStats'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      return { ...order, items };
    } catch (error) {
      toast({
        title: payment ? 'Couldn’t settle order' : 'Couldn’t update order',
        description: error.message,
        variant: 'destructive',
      });
      return null;
    }
  };

  return { createOrder, updateQueuedOrder };
};

export const useDineInOrder = () => useCounterOrder('dine_in');
export const useTakeawayOrder = () => useCounterOrder('takeaway');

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

      const rpcMissing = isMissingRpc(rpcError);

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
      } else if (rpcError) {
        throw rpcError;
      }

      const { data: updated, error: fetchError } = await supabase
        .from('orders')
        .select(ORDER_DETAILS_SELECT)
        .eq('id', orderId)
        .single();
      if (fetchError) throw fetchError;

      queryClient.invalidateQueries({ queryKey: ['orderQueue'] });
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
