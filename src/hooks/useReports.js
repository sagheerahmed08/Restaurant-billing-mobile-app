import { useCallback, useEffect, useMemo, useState } from 'react';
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

export const useReports = (filterType, customValues) => {
  const [orders, setOrders] = useState([]);
  const [items, setItems] = useState([]);
  const [newCustomers, setNewCustomers] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const { startDate, endDate } = useMemo(
    () => getStartAndEndDatesForFilter(filterType, customValues),
    [filterType, customValues]
  );

  const fetchReports = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');

    // Only settled orders count as sales — open and cancelled ones are excluded.
    let ordersQuery = supabase
      .from('orders')
      .select('id, invoice_number, order_type, payment_method, total_amount, subtotal, discount_amount, tax_amount, closed_at')
      .eq('status', 'paid')
      .order('closed_at', { ascending: true });

    let itemsQuery = supabase
      .from('order_items')
      .select('quantity, unit_price, total_price, item_name, variant_name, orders!inner(status, closed_at)')
      .eq('orders.status', 'paid');

    let customersQuery = supabase
      .from('customers')
      .select('id', { count: 'exact', head: true });

    if (startDate && endDate) {
      const from = startDate.toISOString();
      const to = endDate.toISOString();
      ordersQuery = ordersQuery.gte('closed_at', from).lte('closed_at', to);
      itemsQuery = itemsQuery.filter('orders.closed_at', 'gte', from).filter('orders.closed_at', 'lte', to);
      customersQuery = customersQuery.gte('created_at', from).lte('created_at', to);
    }

    const [ordersRes, itemsRes, customersRes] = await Promise.all([ordersQuery, itemsQuery, customersQuery]);

    const failure = ordersRes.error || itemsRes.error || customersRes.error;
    if (failure) {
      setError(failure.message);
      setOrders([]);
      setItems([]);
      setNewCustomers(0);
    } else {
      setOrders(ordersRes.data || []);
      setItems(itemsRes.data || []);
      setNewCustomers(customersRes.count || 0);
    }
    setLoading(false);
  }, [startDate, endDate]);

  useEffect(() => {
    fetchReports();
    const channel = supabase
      .channel('reports_channel')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => fetchReports(true))
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [fetchReports]);

  const report = useMemo(() => {
    const totalSales = sum(orders, (o) => o.total_amount);
    const totalOrders = orders.length;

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
      totalSales,
      totalOrders,
      averageOrderValue: totalOrders > 0 ? totalSales / totalOrders : 0,
      newCustomers,
      byType,
      payments: Object.values(payments).sort((a, b) => b.value - a.value),
      topItems: Object.values(grouped).sort((a, b) => b.quantity - a.quantity),
      series: buildSeries(orders, startDate, endDate),
    };
  }, [orders, items, newCustomers, startDate, endDate]);

  return { ...report, loading, error, refetch: fetchReports };
};
