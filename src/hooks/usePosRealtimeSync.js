import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { supabase } from '@/lib/supabase';

/**
 * Shared Postgres Realtime subscription for active staff sessions.
 * Coalesces bursts of order writes into a single debounced React Query
 * invalidation batch and refreshes stale queries when Android/Web resumes.
 */
export const usePosRealtimeSync = () => {
  const queryClient = useQueryClient();

  useEffect(() => {
    let orderTimer = null;
    let activeChannel = null;
    let retryTimer = null;
    let cancelled = false;

    const flushAll = (includeMenu = false) => {
      queryClient.invalidateQueries({ queryKey: ['dashboardStats'] });
      queryClient.invalidateQueries({ queryKey: ['orderQueue'] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      if (includeMenu) {
        queryClient.invalidateQueries({ queryKey: ['menu'] });
      }
    };

    const scheduleOrders = () => {
      if (orderTimer) clearTimeout(orderTimer);
      orderTimer = setTimeout(() => flushAll(false), 150);
    };

    const connectChannel = () => {
      if (cancelled) return;
      if (activeChannel) {
        supabase.removeChannel(activeChannel);
      }
      activeChannel = supabase
        .channel(`pos_shared_sync_${Date.now()}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, scheduleOrders)
        .subscribe((status) => {
          if (cancelled) return;
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            if (retryTimer) clearTimeout(retryTimer);
            retryTimer = setTimeout(connectChannel, 4000);
          }
        });
    };

    connectChannel();

    const onOnline = () => {
      flushAll(true);
      connectChannel();
    };
    window.addEventListener('online', onOnline);

    let removeAppListener = null;
    if (Capacitor.isNativePlatform()) {
      CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive && !cancelled) {
          flushAll(true);
        }
      }).then((handle) => {
        if (cancelled) handle.remove();
        else removeAppListener = () => handle.remove();
      }).catch(() => {});
    }

    return () => {
      cancelled = true;
      if (orderTimer) clearTimeout(orderTimer);
      if (retryTimer) clearTimeout(retryTimer);
      window.removeEventListener('online', onOnline);
      removeAppListener?.();
      if (activeChannel) {
        supabase.removeChannel(activeChannel);
      }
    };
  }, [queryClient]);
};
