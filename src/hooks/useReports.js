import { useCallback, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { buildReportMetrics } from '@/lib/reportAnalytics';
import { getStartAndEndDatesForFilter } from '@/utils/dateUtils';

const BASE_ORDERS_COLUMNS =
  'id, invoice_number, order_type, table_name, status, fulfillment_status, customer_name, customer_phone, payment_method, total_amount, subtotal, discount_type, discount_value, discount_amount, tax_amount, whatsapp_status, created_at, closed_at, updated_at';

const isMissingColumn = (error) =>
  error?.code === '42703' || error?.code === 'PGRST204' || /does not exist/i.test(error?.message || '');

const fetchReportsFromDb = async (startIso, endIso) => {
  const buildPaidQuery = (columns) => {
    let q = supabase
      .from('orders')
      .select(columns)
      .eq('status', 'paid')
      .order('closed_at', { ascending: true });
    if (startIso && endIso) q = q.gte('closed_at', startIso).lte('closed_at', endIso);
    return q;
  };

  let cancelledQuery = supabase
    .from('orders')
    .select('id, invoice_number, order_type, table_name, customer_name, customer_phone, status, total_amount, subtotal, discount_amount, tax_amount, created_at, closed_at, updated_at')
    .eq('status', 'cancelled')
    .order('closed_at', { ascending: false });

  let itemsQuery = supabase
    .from('order_items')
    .select('id, order_id, quantity, unit_price, total_price, item_name, variant_name, created_at, orders!inner(status, closed_at, invoice_number, order_type, table_name)')
    .eq('orders.status', 'paid');

  let customersQuery = supabase
    .from('customers')
    .select('id', { count: 'exact', head: true });

  if (startIso && endIso) {
    cancelledQuery = cancelledQuery.gte('closed_at', startIso).lte('closed_at', endIso);
    itemsQuery = itemsQuery.filter('orders.closed_at', 'gte', startIso).filter('orders.closed_at', 'lte', endIso);
    customersQuery = customersQuery.gte('created_at', startIso).lte('created_at', endIso);
  }

  let [ordersRes, cancelledRes, itemsRes, customersRes] = await Promise.all([
    buildPaidQuery(`${BASE_ORDERS_COLUMNS}, amount_received`),
    cancelledQuery,
    itemsQuery,
    customersQuery,
  ]);

  if (ordersRes.error && isMissingColumn(ordersRes.error)) {
    ordersRes = await buildPaidQuery(BASE_ORDERS_COLUMNS);
  }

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

  const fetchReports = useCallback(() => refetch(), [refetch]);

  const report = useMemo(
    () => buildReportMetrics({
      orders: data?.orders || [],
      cancelledOrders: data?.cancelledOrders || [],
      items: data?.items || [],
      newCustomers: data?.newCustomers || 0,
      startDate,
      endDate,
    }),
    [data, startDate, endDate]
  );

  return {
    ...report,
    items: data?.items || [],
    startDate,
    endDate,
    loading,
    error: queryError?.message || '',
    refetch: fetchReports,
  };
};
