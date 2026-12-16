import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { getStartAndEndDatesForFilter } from '@/utils/dateUtils';

export const PAGE_SIZE = 20;

const SELECT = `
  id, invoice_number, order_type, fulfillment_status, status,
  customer_name, customer_phone, table_name, total_amount,
  created_at, closed_at, order_items(count)
`;

// PostgREST splits `or=` on commas and parentheses, so a search term containing
// them would corrupt the filter rather than just failing to match.
const sanitise = (term) => term.replace(/[,()]/g, ' ').trim();

const applyFilters = (query, { search, filter, range, customDate }) => {
  if (filter === 'Dine In') query = query.eq('order_type', 'dine_in');
  if (filter === 'Take Away') query = query.eq('order_type', 'takeaway');
  if (filter === 'Paid') query = query.eq('status', 'paid');
  if (filter === 'Open') query = query.eq('status', 'open');
  // Orders closed without charge. They are out of every live view, so history
  // is the only place left to look for one.
  if (filter === 'Cancelled') query = query.eq('status', 'cancelled');

  const { startDate, endDate } = getStartAndEndDatesForFilter(range, { customDate });
  if (startDate && endDate) {
    query = query.gte('created_at', startDate.toISOString()).lte('created_at', endDate.toISOString());
  }

  const term = sanitise(search || '');
  if (term) {
    const like = `%${term}%`;
    query = query.or(
      [
        `invoice_number.ilike.${like}`,
        `customer_name.ilike.${like}`,
        `customer_phone.ilike.${like}`,
        `table_name.ilike.${like}`,
      ].join(',')
    );
  }
  return query;
};

export const useOrderList = ({ search, filter, range, customDate }) => {
  const [orders, setOrders] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  // Debounce the search so typing doesn't fire a query per keystroke.
  const [debouncedSearch, setDebouncedSearch] = useState(search);
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const criteria = useMemo(
    () => ({ search: debouncedSearch, filter, range, customDate }),
    [debouncedSearch, filter, range, customDate]
  );

  // Guards against an earlier, slower request overwriting a newer one.
  const requestId = useRef(0);

  const fetchPage = useCallback(async (pageIndex, { append, silent = false }) => {
    const id = ++requestId.current;
    if (append) setLoadingMore(true); else if (!silent) setLoading(true);
    setError('');

    let query = supabase.from('orders').select(SELECT, { count: 'exact' });
    query = applyFilters(query, criteria)
      .order('created_at', { ascending: false })
      .range(pageIndex * PAGE_SIZE, pageIndex * PAGE_SIZE + PAGE_SIZE - 1);

    const { data, error: queryError, count } = await query;
    if (id !== requestId.current) return; // a newer request already won

    if (queryError) {
      setError(queryError.message);
      if (!append) setOrders([]);
    } else {
      setOrders((current) => (append ? [...current, ...(data || [])] : data || []));
      setTotal(count ?? 0);
      setPage(pageIndex);
    }
    setLoading(false);
    setLoadingMore(false);
  }, [criteria]);

  useEffect(() => { fetchPage(0, { append: false }); }, [fetchPage]);

  // Live updates, but only while the reader is still on the first page. Once
  // they have paged further back, silently resetting to page one would throw
  // away what they scrolled to every time a colleague settles a bill.
  const pageRef = useRef(0);
  pageRef.current = page;

  useEffect(() => {
    const channel = supabase
      .channel('orders_list_channel')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => {
        if (pageRef.current === 0) fetchPage(0, { append: false, silent: true });
      })
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [fetchPage]);

  return {
    orders,
    total,
    loading,
    loadingMore,
    error,
    hasMore: orders.length < total,
    loadMore: () => fetchPage(page + 1, { append: true }),
    refetch: () => fetchPage(0, { append: false }),
  };
};
