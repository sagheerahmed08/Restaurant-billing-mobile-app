import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { supabase } from '@/lib/supabase';

const DISMISSED_KEY = 'digibill.dismissedNotifications';

/**
 * Alerts are derived from live table and order state rather than stored in a
 * notifications table. Two reasons: a POS runs on more than one device, and a
 * derived alert cannot drift from reality — settle the bill and the "bill
 * requested" alert disappears on its own, on every terminal, with no cleanup.
 *
 * Only the dismissed set is stored, per device, because clearing an alert at
 * the counter shouldn't clear it on the kitchen tablet.
 *
 * Ids encode the state, so moving an order pending -> preparing -> ready
 * produces a new id each time and alerts again.
 */
const readDismissed = () => {
  try {
    const raw = localStorage.getItem(DISMISSED_KEY);
    return new Set(raw ? JSON.parse(raw) : []);
  } catch {
    return new Set();
  }
};

const writeDismissed = (set) => {
  try {
    localStorage.setItem(DISMISSED_KEY, JSON.stringify([...set]));
  } catch {
    // private mode or blocked storage - alerts just won't stay dismissed
  }
};

const TAKEAWAY_ALERTS = {
  pending: { title: 'New takeaway order', tone: 'blue' },
  preparing: { title: 'Order being prepared', tone: 'amber' },
  ready: { title: 'Ready for pickup', tone: 'emerald' },
};

const DINE_IN_ALERTS = {
  pending: { title: 'New dine-in order', tone: 'blue' },
  preparing: { title: 'Dine-in being prepared', tone: 'amber' },
  ready: { title: 'Ready to serve', tone: 'emerald' },
};

// A short two-note chime built in the browser, so there's no audio asset to
// ship and nothing to 404 offline.
const playPing = () => {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    // Browsers hold the context suspended until the page has been interacted
    // with; in a POS it always has been by this point.
    ctx.resume?.();
    [[880, 0], [1175, 0.12]].forEach(([freq, offset]) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t = ctx.currentTime + offset;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.2, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      osc.start(t);
      osc.stop(t + 0.2);
    });
    setTimeout(() => ctx.close?.(), 800);
  } catch {
    // audio blocked - the badge and list still work
  }
};

export const useNotifications = () => {
  const [orders, setOrders] = useState([]);
  const [dismissed, setDismissed] = useState(readDismissed);
  const [muted, setMuted] = useState(() => localStorage.getItem('digibill.muteAlerts') === '1');

  // Nothing should chime for alerts that already existed when the page opened.
  // The baseline is taken from the first *loaded* list, not the empty one
  // before the fetch returns: otherwise every existing alert looked new the
  // moment the data arrived, and the dashboard chimed each time it opened.
  const seenIds = useRef(null);
  const [loaded, setLoaded] = useState(false);

  const fetchState = useCallback(async () => {
    const { data, error } = await supabase
      .from('orders')
      .select('id, invoice_number, order_type, table_name, customer_name, total_amount, fulfillment_status, created_at')
      .eq('status', 'open');
    if (!error) {
      setOrders(data || []);
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchState();
    const channel = supabase
      .channel('notifications_channel')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, fetchState)
      .subscribe();

    const onResume = () => {
      if (!document.hidden && !cancelled) fetchState();
    };
    window.addEventListener('online', onResume);
    document.addEventListener('visibilitychange', onResume);

    let removeAppListener = null;
    if (Capacitor.isNativePlatform()) {
      CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive && !cancelled) fetchState();
      }).then((handle) => {
        if (cancelled) handle.remove();
        else removeAppListener = () => handle.remove();
      }).catch(() => {});
    }

    return () => {
      cancelled = true;
      window.removeEventListener('online', onResume);
      document.removeEventListener('visibilitychange', onResume);
      removeAppListener?.();
      supabase.removeChannel(channel);
    };
  }, [fetchState]);

  const all = useMemo(() => {
    const list = [];

    orders.forEach((order) => {
      const status = order.fulfillment_status || 'pending';
      const isTakeaway = order.order_type === 'takeaway';
      const meta = (isTakeaway ? TAKEAWAY_ALERTS : DINE_IN_ALERTS)[status];
      if (!meta) return;
      const who = order.customer_name || (isTakeaway ? 'Walk-in customer' : 'Dine-in guest');
      list.push({
        id: `ord-${order.id}-${status}`,
        title: meta.title,
        body: `${order.invoice_number || 'Draft'} · ${who}`,
        tone: meta.tone,
        to: isTakeaway ? '/takeaway' : '/dine-in',
        at: order.created_at,
      });
    });

    return list;
  }, [orders]);

  const visible = useMemo(() => all.filter((n) => !dismissed.has(n.id)), [all, dismissed]);

  // Chime when an alert id appears that wasn't there before.
  useEffect(() => {
    if (!loaded) return;
    const ids = new Set(visible.map((n) => n.id));
    if (seenIds.current === null) {
      seenIds.current = ids;
      return;
    }
    const isNew = [...ids].some((id) => !seenIds.current.has(id));
    seenIds.current = ids;
    if (isNew && !muted) playPing();
  }, [visible, muted, loaded]);

  // Drop dismissals whose alert no longer exists, so the list can't grow forever
  // and a table that requests the bill again alerts properly.
  useEffect(() => {
    if (dismissed.size === 0) return;
    const live = new Set(all.map((n) => n.id));
    const pruned = new Set([...dismissed].filter((id) => live.has(id)));
    if (pruned.size !== dismissed.size) {
      setDismissed(pruned);
      writeDismissed(pruned);
    }
  }, [all, dismissed]);

  const dismiss = useCallback((id) => {
    setDismissed((current) => {
      const next = new Set(current).add(id);
      writeDismissed(next);
      return next;
    });
  }, []);

  const clearAll = useCallback(() => {
    setDismissed((current) => {
      const next = new Set(current);
      all.forEach((n) => next.add(n.id));
      writeDismissed(next);
      return next;
    });
  }, [all]);

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      const next = !m;
      try { localStorage.setItem('digibill.muteAlerts', next ? '1' : '0'); } catch { /* ignore */ }
      return next;
    });
  }, []);

  return { notifications: visible, count: visible.length, dismiss, clearAll, muted, toggleMute };
};
