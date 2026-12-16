import { useCallback, useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { getStartAndEndDatesForFilter } from '@/utils/dateUtils';
import { useToast } from '@/components/ui/use-toast';

const TAKEAWAY_QUEUE_KEY = ['takeawayQueue'];
const FLOW = ['pending', 'preparing', 'ready'];

/**
 * The stage after `current`, or null when there isn't one.
 *
 * Anything outside the kitchen flow — completed, cancelled, whatever a later
 * migration adds — has no next stage.
 */
export const nextTakeawayStage = (current) => {
  const index = FLOW.indexOf(current);
  return index === -1 ? null : FLOW[index + 1] || null;
};

const COLUMNS = 'id, invoice_number, customer_name, total_amount, status, fulfillment_status, created_at, closed_at, order_items(count)';

const fetchTakeawayFromDb = async () => {
  const { startDate } = getStartAndEndDatesForFilter('today');
  const dayStart = startDate.toISOString();

  const [activeRes, doneRes] = await Promise.all([
    supabase.from('orders').select(COLUMNS)
      .eq('order_type', 'takeaway').eq('status', 'open')
      .order('created_at', { ascending: false }),
    supabase.from('orders').select(COLUMNS)
      .eq('order_type', 'takeaway').eq('status', 'paid')
      .or(`closed_at.gte.${dayStart},and(closed_at.is.null,created_at.gte.${dayStart})`)
      .order('created_at', { ascending: false }),
  ]);

  const failure = activeRes.error || doneRes.error;
  if (failure) throw failure;

  return {
    activeOrders: activeRes.data || [],
    completedToday: doneRes.data || [],
  };
};

/**
 * Deep module owning the takeaway queue's dual-window queries, realtime sync,
 * and optimistic `requireOpen` transitions so `Takeaway.jsx` stays focused on
 * presentation.
 */
export const useTakeawayQueue = (currencySymbol = '₹') => {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);

  const { data, isLoading: loading, error: queryError, refetch } = useQuery({
    queryKey: TAKEAWAY_QUEUE_KEY,
    queryFn: fetchTakeawayFromDb,
  });

  useEffect(() => {
    const channel = supabase
      .channel('takeaway-orders')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => {
        queryClient.invalidateQueries({ queryKey: TAKEAWAY_QUEUE_KEY });
      })
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [queryClient]);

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
      await queryClient.invalidateQueries({ queryKey: TAKEAWAY_QUEUE_KEY });
      return false;
    }
    await queryClient.invalidateQueries({ queryKey: TAKEAWAY_QUEUE_KEY });
    return true;
  }, [queryClient, toast]);

  const advance = useCallback(async (order) => {
    const next = nextTakeawayStage(order.fulfillment_status || 'pending');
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
    if (ok) toast({ title: 'Order closed', description: `${order.invoice_number} was not charged.` });
    return ok;
  }, [toast, updateOrder]);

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
    toast({
      title: 'Payment Received',
      description: change > 0
        ? `${order.invoice_number} · Change ${currencySymbol}${change.toFixed(2)}`
        : `${order.invoice_number} settled.`,
    });
    return true;
  }, [currencySymbol, toast, updateOrder]);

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
