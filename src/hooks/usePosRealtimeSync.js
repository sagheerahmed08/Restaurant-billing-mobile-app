import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

/**
 * Shared Postgres Realtime subscription for active staff sessions.
 * Coalesces bursts of multi-table writes (for example settling an order and
 * freeing its table) into a single debounced React Query invalidation batch
 * instead of each hook opening its own overlapping channel.
 */
export const usePosRealtimeSync = () => {
  const queryClient = useQueryClient();

  useEffect(() => {
    let orderTimer = null;
    let tableTimer = null;

    const flushOrders = () => {
      queryClient.invalidateQueries({ queryKey: ['dashboardStats'] });
      queryClient.invalidateQueries({ queryKey: ['tables'] });
      queryClient.invalidateQueries({ queryKey: ['takeawayQueue'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
    };

    const scheduleOrders = () => {
      if (orderTimer) clearTimeout(orderTimer);
      orderTimer = setTimeout(flushOrders, 150);
    };

    const scheduleTables = () => {
      if (tableTimer) clearTimeout(tableTimer);
      tableTimer = setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ['tables'] });
      }, 150);
    };

    const channel = supabase
      .channel('pos_shared_sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, scheduleOrders)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'restaurant_tables' }, scheduleTables)
      .subscribe();

    return () => {
      if (orderTimer) clearTimeout(orderTimer);
      if (tableTimer) clearTimeout(tableTimer);
      supabase.removeChannel(channel);
    };
  }, [queryClient]);
};
