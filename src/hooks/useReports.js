import { useCallback, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { getStartAndEndDatesForFilter } from '@/utils/dateUtils';

const PAYMENT_LABELS = { CASH: 'Cash', UPI: 'UPI', CARD: 'Card' };

const sum = (rows, pick) => rows.reduce((total, row) => total + (Number(pick(row)) || 0), 0);

// A single day reads best broken into hours; longer ranges into days.
const buildSeries = (orders, startDate, endDate) => {
  if (!startDate || !endDate) {
    const byDay = new Map();
    orders.forEach((order) => {
      const key = new Date(order.closed_at).toISOString().slice(0, 10);
      byDay.set(key, (byDay.get(key) || 0) + Number(order.total_amount || 0));
    });
    return [...byDay.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => ({ label: key.slice(5), value }));
  }

  const spanDays = Math.round((endDate - startDate) / 86400000);

  if (spanDays <= 1) {
    const hours = Array.from({ length: 24 }, (_, hour) => ({ label: `${hour}`, value: 0 }));
    orders.forEach((order) => {
      hours[new Date(order.closed_at).getHours()].value += Number(order.total_amount || 0);
    });
    return hours;
  }

  const days = [];
  for (let cursor = new Date(startDate); cursor <= endDate; cursor.setDate(cursor.getDate() + 1)) {
    days.push({ key: new Date(cursor).toDateString(), label: `${cursor.getDate()}/${cursor.getMonth() + 1}`, value: 0 });
  }
  const index = new Map(days.map((day, i) => [day.key, i]));
  orders.forEach((order) => {
    const i = index.get(new Date(order.closed_at).toDateString());
    if (i !== undefined) days[i].value += Number(order.total_amount || 0);
  });
  return days;
};

const fetchReportsFromDb = async (startIso, endIso) => {
  // Only settled orders count as sales — open and cancelled ones are excluded.
  let ordersQuery = supabase
    .from('orders')
    .select('id, invoice_number, order_type, table_name, status, payment_method, total_amount, subtotal, discount_amount, tax_amount, created_at, closed_at, updated_at')
    .eq('status', 'paid')
    .order('closed_at', { ascending: true });

  let cancelledQuery = supabase
    .from('orders')
    .select('id, invoice_number, order_type, table_name, status, total_amount, subtotal, discount_amount, tax_amount, created_at, closed_at')
    .eq('status', 'cancelled')
    .order('closed_at', { ascending: false });

  let itemsQuery = supabase
    .from('order_items')
    .select('quantity, unit_price, total_price, item_name, variant_name, orders!inner(status, closed_at)')
    .eq('orders.status', 'paid');

  let customersQuery = supabase
    .from('customers')
    .select('id', { count: 'exact', head: true });

  if (startIso && endIso) {
    ordersQuery = ordersQuery.gte('closed_at', startIso).lte('closed_at', endIso);
    cancelledQuery = cancelledQuery.gte('closed_at', startIso).lte('closed_at', endIso);
    itemsQuery = itemsQuery.filter('orders.closed_at', 'gte', startIso).filter('orders.closed_at', 'lte', endIso);
    customersQuery = customersQuery.gte('created_at', startIso).lte('created_at', endIso);
  }

  const [ordersRes, cancelledRes, itemsRes, customersRes] = await Promise.all([
    ordersQuery,
    cancelledQuery,
    itemsQuery,
    customersQuery,
  ]);
  const failure = ordersRes.error || cancelledRes.error || itemsRes.error || customersRes.error;
  if (failure) throw failure;

  return {
    orders: ordersRes.data || [],
    cancelledOrders: cancelledRes.data || [],
    items: itemsRes.data || [],
    newCustomers: customersRes.count || 0,
  };
};

export const useReports = (filterType, customValues) => {
  const queryClient = useQueryClient();
  const { startDate, endDate } = useMemo(
    () => getStartAndEndDatesForFilter(filterType, customValues),
    [filterType, customValues]
  );

  const startIso = startDate ? startDate.toISOString() : null;
  const endIso = endDate ? endDate.toISOString() : null;

  const { data, isLoading: loading, error: queryError, refetch } = useQuery({
    queryKey: ['reports', filterType, startIso, endIso],
    queryFn: () => fetchReportsFromDb(startIso, endIso),
  });

  useEffect(() => {
    const channel = supabase
      .channel('reports_channel')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => {
        queryClient.invalidateQueries({ queryKey: ['reports'] });
      })
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [queryClient]);

  const fetchReports = useCallback(() => refetch(), [refetch]);

  const report = useMemo(() => {
    const orders = data?.orders || [];
    const cancelledOrders = data?.cancelledOrders || [];
    const items = data?.items || [];
    const newCustomers = data?.newCustomers || 0;

    const totalSales = sum(orders, (o) => o.total_amount);
    const totalDiscounts = sum(orders, (o) => o.discount_amount);
    const totalTax = sum(orders, (o) => o.tax_amount);
    const totalOrders = orders.length;

    const cashTotal = sum(
      orders.filter((o) => (o.payment_method || '').toUpperCase() === 'CASH'),
      (o) => o.total_amount
    );
    const digitalTotal = Math.max(0, totalSales - cashTotal);
    const editedOrders = orders.filter((o) => Boolean(o.updated_at));
    const cancelledTotal = sum(cancelledOrders, (o) => o.total_amount);

    const byType = { dine_in: { count: 0, value: 0 }, takeaway: { count: 0, value: 0 } };
    orders.forEach((order) => {
      const bucket = byType[order.order_type] || byType.dine_in;
      bucket.count += 1;
      bucket.value += Number(order.total_amount || 0);
    });

    const payments = {};
    orders.forEach((order) => {
      const key = order.payment_method || 'Unrecorded';
      const label = PAYMENT_LABELS[key] || key;
      if (!payments[label]) payments[label] = { label, count: 0, value: 0 };
      payments[label].count += 1;
      payments[label].value += Number(order.total_amount || 0);
    });

    const grouped = {};
    items.forEach((item) => {
      const key = `${item.item_name}__${item.variant_name || ''}`;
      if (!grouped[key]) {
        grouped[key] = { name: item.item_name, variant: item.variant_name, quantity: 0, value: 0 };
      }
      grouped[key].quantity += Number(item.quantity || 0);
      grouped[key].value += Number(item.total_price ?? item.quantity * item.unit_price ?? 0);
    });

    return {
      orders,
      cancelledOrders,
      editedOrders,
      totalSales,
      totalDiscounts,
      totalTax,
      cashTotal,
      digitalTotal,
      cancelledTotal,
      totalOrders,
      averageOrderValue: totalOrders > 0 ? totalSales / totalOrders : 0,
      newCustomers,
      byType,
      payments: Object.values(payments).sort((a, b) => b.value - a.value),
      topItems: Object.values(grouped).sort((a, b) => b.quantity - a.quantity),
      series: buildSeries(orders, startDate, endDate),
    };
  }, [data, startDate, endDate]);

  return { ...report, loading, error: queryError?.message || '', refetch: fetchReports };
};
