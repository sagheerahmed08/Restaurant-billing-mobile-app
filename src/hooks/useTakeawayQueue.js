import { useCallback, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { getStartAndEndDatesForFilter } from '@/utils/dateUtils';
import { useToast } from '@/components/ui/use-toast';

const ORDER_QUEUE_KEY = ['orderQueue'];
const FLOW = ['pending', 'preparing', 'ready'];

/**
 * The stage after `current`, or null when there isn't one.
 *
 * Anything outside the kitchen flow — completed, cancelled, whatever a later
 * migration adds — has no next stage.
 */
export const nextOrderStage = (current) => {
  const index = FLOW.indexOf(current);
  return index === -1 ? null : FLOW[index + 1] || null;
};

export const nextTakeawayStage = nextOrderStage;

const COLUMNS = 'id, invoice_number, order_type, table_name, customer_name, total_amount, status, fulfillment_status, created_at, closed_at, order_items(count)';

const applyOrderTypeFilter = (query, orderType) =>
  orderType === 'dine_in'
    ? query.or('order_type.eq.dine_in,order_type.is.null')
    : query.eq('order_type', 'takeaway');

const fetchOrderQueueFromDb = async (orderType) => {
  const { startDate } = getStartAndEndDatesForFilter('today');
  const dayStart = startDate.toISOString();

  const activeQuery = applyOrderTypeFilter(
    supabase.from('orders').select(COLUMNS).eq('status', 'open'),
    orderType,
  ).order('created_at', { ascending: false });

  const doneQuery = applyOrderTypeFilter(
    supabase.from('orders').select(COLUMNS).eq('status', 'paid'),
    orderType,
  )
    .or(`closed_at.gte.${dayStart},and(closed_at.is.null,created_at.gte.${dayStart})`)
    .order('created_at', { ascending: false });

  const [activeRes, doneRes] = await Promise.all([activeQuery, doneQuery]);

  const failure = activeRes.error || doneRes.error;
  if (failure) throw failure;

  return {
    activeOrders: activeRes.data || [],
    completedToday: doneRes.data || [],
  };
};

/**
 * Shared hook owning the active/completed-today queue, realtime invalidation,
 * kitchen stage transitions, and settlement for both Dine In and Take Away.
 */
export const useOrderQueue = (orderType = 'takeaway', currencySymbol = '₹') => {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);

  const queueKey = [...ORDER_QUEUE_KEY, orderType];

  const { data, isLoading: loading, error: queryError, refetch } = useQuery({
    queryKey: queueKey,
    queryFn: () => fetchOrderQueueFromDb(orderType),
  });

  const fetchOrders = useCallback(() => refetch(), [refetch]);

  const updateOrder = useCallback(async (order, changes, { requireOpen = false } = {}) => {
    let query = supabase.from('orders').update(changes).eq('id', order.id);
    if (requireOpen) query = query.eq('status', 'open');

    const { data: updated, error: updateError } = await query.select('id');
    if (updateError) {
      toast({ title: 'Update failed', description: updateError.message, variant: 'destructive' });
      return false;
    }
    if (requireOpen && (updated || []).length === 0) {
      toast({
        title: 'Already settled',
        description: `${order.invoice_number} was closed on another device.`,
        variant: 'destructive',
      });
      await queryClient.invalidateQueries({ queryKey: ORDER_QUEUE_KEY });
      return false;
    }
    await queryClient.invalidateQueries({ queryKey: ORDER_QUEUE_KEY });
    return true;
  }, [queryClient, toast]);

  const advance = useCallback(async (order) => {
    const next = nextOrderStage(order.fulfillment_status || 'pending');
    if (!next) return;
    const ok = await updateOrder(order, { fulfillment_status: next }, { requireOpen: true });
    if (ok) toast({ title: `Marked ${next}`, description: order.invoice_number });
  }, [toast, updateOrder]);

  const closeOrder = useCallback(async (order) => {
    const ok = await updateOrder(order, {
      status: 'cancelled',
      fulfillment_status: 'cancelled',
      closed_at: new Date().toISOString(),
    }, { requireOpen: true });
    if (ok) {
      queryClient.invalidateQueries({ queryKey: ['dashboardStats'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      toast({ title: 'Order closed', description: `${order.invoice_number} was not charged.` });
    }
    return ok;
  }, [queryClient, toast, updateOrder]);

  const settleOrder = useCallback(async (order, { paymentMethod, amountReceived, change }) => {
    if (!order) return false;
    setSaving(true);
    const ok = await updateOrder(order, {
      status: 'paid',
      fulfillment_status: 'completed',
      payment_method: paymentMethod,
      amount_received: amountReceived,
      closed_at: new Date().toISOString(),
    }, { requireOpen: true });
    setSaving(false);
    if (!ok) return false;
    queryClient.invalidateQueries({ queryKey: ['dashboardStats'] });
    queryClient.invalidateQueries({ queryKey: ['reports'] });
    toast({
      title: 'Payment Received',
      description: change > 0
        ? `${order.invoice_number} · Change ${currencySymbol}${change.toFixed(2)}`
        : `${order.invoice_number} settled.`,
    });
    return true;
  }, [currencySymbol, queryClient, toast, updateOrder]);

  return {
    activeOrders: data?.activeOrders || [],
    completedToday: data?.completedToday || [],
    loading,
    error: queryError?.message || '',
    saving,
    refetch: fetchOrders,
    advance,
    closeOrder,
    settleOrder,
  };
};

export const useDineInQueue = (currencySymbol = '₹') => useOrderQueue('dine_in', currencySymbol);
export const useTakeawayQueue = (currencySymbol = '₹') => useOrderQueue('takeaway', currencySymbol);
