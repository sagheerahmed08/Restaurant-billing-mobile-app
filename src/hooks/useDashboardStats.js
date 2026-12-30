import { useCallback, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { readDashboardSnapshot, saveDashboardSnapshot } from '@/lib/appCache';

export const DASHBOARD_STATS_KEY = ['dashboardStats'];

const dayBounds = (daysAgo = 0) => {
  const start = new Date();
  start.setDate(start.getDate() - daysAgo);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setHours(23, 59, 59, 999);
  return { start, end };
};

export const fetchDashboardStatsFromDb = async () => {
  const today = dayBounds(0);
  const yesterday = dayBounds(1);

  const [todayRes, yesterdayRes, openRes] = await Promise.all([
    supabase
      .from('orders')
      .select('id, invoice_number, table_name, order_type, customer_name, payment_method, total_amount, closed_at, order_items(count)')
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
    supabase
      .from('orders')
      .select('id, order_type')
      .eq('status', 'open'),
  ]);

  const failure = todayRes.error || yesterdayRes.error || openRes.error;
  if (failure) throw failure;

  const openOrders = openRes.data || [];
  const openTakeawayCount = openOrders.filter((o) => o.order_type === 'takeaway').length;
  const openDineInCount = openOrders.length - openTakeawayCount;

  const result = {
    todaysOrders: todayRes.data || [],
    yesterdayRevenue: (yesterdayRes.data || []).reduce((sum, o) => sum + o.total_amount, 0),
    openOrdersCount: openOrders.length,
    openDineInCount,
    openTakeawayCount,
  };
  saveDashboardSnapshot({ ...result, savedAt: Date.now() });
  return result;
};

export const useDashboardStats = () => {
  const { data, isLoading: loading, error: queryError, refetch } = useQuery({
    queryKey: DASHBOARD_STATS_KEY,
    queryFn: fetchDashboardStatsFromDb,
    initialData: () => readDashboardSnapshot() ?? undefined,
    initialDataUpdatedAt: () => readDashboardSnapshot()?.savedAt,
  });

  const fetchStats = useCallback(() => refetch(), [refetch]);

  return useMemo(() => {
    const todaysOrders = data?.todaysOrders || [];
    const yesterdayRevenue = data?.yesterdayRevenue || 0;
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
      error: queryError?.message || '',
      todaysOrders,
      todaysRevenue,
      yesterdayRevenue,
      revenueChangePct,
      hourlyRevenue,
      openOrdersCount: data?.openOrdersCount || 0,
      openDineInCount: data?.openDineInCount || 0,
      openTakeawayCount: data?.openTakeawayCount || 0,
      fetchStats,
    };
  }, [data, loading, queryError, fetchStats]);
};
