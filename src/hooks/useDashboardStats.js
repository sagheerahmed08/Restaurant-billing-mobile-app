import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/lib/supabase';

const dayBounds = (daysAgo = 0) => {
  const start = new Date();
  start.setDate(start.getDate() - daysAgo);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setHours(23, 59, 59, 999);
  return { start, end };
};

export const useDashboardStats = () => {
  const [todaysOrders, setTodaysOrders] = useState([]);
  const [yesterdayRevenue, setYesterdayRevenue] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const hasLoaded = useRef(false);

  const fetchStats = useCallback(async () => {
    if (!hasLoaded.current) setLoading(true);
    setError('');
    const today = dayBounds(0);
    const yesterday = dayBounds(1);

    const [todayRes, yesterdayRes] = await Promise.all([
      supabase
        .from('orders')
        .select('id, invoice_number, table_name, order_type, payment_method, total_amount, closed_at, order_items(count)')
        .eq('status', 'paid')
        .gte('closed_at', today.start.toISOString())
        .lte('closed_at', today.end.toISOString())
        .order('closed_at', { ascending: false }),
      supabase
        .from('orders')
        .select('total_amount')
        .eq('status', 'paid')
        .gte('closed_at', yesterday.start.toISOString())
        .lte('closed_at', yesterday.end.toISOString()),
    ]);

    const failure = todayRes.error || yesterdayRes.error;
    if (failure) {
      setError(failure.message);
      setTodaysOrders([]);
      setYesterdayRevenue(0);
    } else {
      setTodaysOrders(todayRes.data || []);
      setYesterdayRevenue((yesterdayRes.data || []).reduce((sum, o) => sum + o.total_amount, 0));
    }
    hasLoaded.current = true;
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchStats();
    const channel = supabase
      .channel('dashboard_stats_channel')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, fetchStats)
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [fetchStats]);

  const todaysRevenue = todaysOrders.reduce((sum, o) => sum + o.total_amount, 0);
  const revenueChangePct = yesterdayRevenue > 0
    ? ((todaysRevenue - yesterdayRevenue) / yesterdayRevenue) * 100
    : (todaysRevenue > 0 ? 100 : 0);

  const hourlyRevenue = Array.from({ length: 24 }, () => 0);
  todaysOrders.forEach((o) => {
    if (!o.closed_at) return;
    hourlyRevenue[new Date(o.closed_at).getHours()] += o.total_amount;
  });

  return {
    loading,
    error,
    todaysOrders,
    todaysRevenue,
    yesterdayRevenue,
    revenueChangePct,
    hourlyRevenue,
    fetchStats,
  };
};
