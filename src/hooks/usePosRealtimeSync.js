import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

/**
 * Shared Postgres Realtime subscription for active staff sessions.
 * Coalesces bursts of order writes into a single debounced React Query
 * invalidation batch instead of each hook opening its own channel.
 */
export const usePosRealtimeSync = () => {
  const queryClient = useQueryClient();

  useEffect(() => {
    let orderTimer = null;

    const flushOrders = () => {
      queryClient.invalidateQueries({ queryKey: ['dashboardStats'] });
      queryClient.invalidateQueries({ queryKey: ['orderQueue'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
    };

    const scheduleOrders = () => {
      if (orderTimer) clearTimeout(orderTimer);
      orderTimer = setTimeout(flushOrders, 150);
    };

    const channel = supabase
      .channel('pos_shared_sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, scheduleOrders)
      .subscribe();

    return () => {
      if (orderTimer) clearTimeout(orderTimer);
      supabase.removeChannel(channel);
    };
  }, [queryClient]);
};
