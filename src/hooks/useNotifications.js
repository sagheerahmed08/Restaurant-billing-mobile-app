import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  const [tables, setTables] = useState([]);
  const [orders, setOrders] = useState([]);
  const [dismissed, setDismissed] = useState(readDismissed);
  const [muted, setMuted] = useState(() => localStorage.getItem('digibill.muteAlerts') === '1');

  // Nothing should chime for alerts that already existed when the page opened.
  const seenIds = useRef(null);

  const fetchState = useCallback(async () => {
    const [tablesRes, ordersRes] = await Promise.all([
      supabase.from('restaurant_tables').select('id, name, status').eq('status', 'bill_requested'),
      supabase
        .from('orders')
        .select('id, invoice_number, customer_name, total_amount, fulfillment_status, created_at')
        .eq('order_type', 'takeaway')
        .eq('status', 'open'),
    ]);
    if (!tablesRes.error) setTables(tablesRes.data || []);
    if (!ordersRes.error) setOrders(ordersRes.data || []);
  }, []);

  useEffect(() => {
    fetchState();
    const channel = supabase
      .channel('notifications_channel')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'restaurant_tables' }, fetchState)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, fetchState)
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [fetchState]);

  const all = useMemo(() => {
    const list = [];

    tables.forEach((table) => {
      list.push({
        id: `bill-${table.id}`,
        title: 'Bill requested',
        body: table.name,
        tone: 'amber',
        to: `/tables/${table.id}`,
        at: null,
      });
    });

    orders.forEach((order) => {
      const status = order.fulfillment_status || 'pending';
      const meta = TAKEAWAY_ALERTS[status];
      if (!meta) return;
      list.push({
        id: `ta-${order.id}-${status}`,
        title: meta.title,
        body: `${order.invoice_number || 'Draft'} · ${order.customer_name || 'Walk-in customer'}`,
        tone: meta.tone,
        to: '/takeaway',
        at: order.created_at,
      });
    });

    return list;
  }, [tables, orders]);

  const visible = useMemo(() => all.filter((n) => !dismissed.has(n.id)), [all, dismissed]);

  // Chime when an alert id appears that wasn't there before.
  useEffect(() => {
    const ids = new Set(visible.map((n) => n.id));
    if (seenIds.current === null) {
      seenIds.current = ids;
      return;
    }
    const isNew = [...ids].some((id) => !seenIds.current.has(id));
    seenIds.current = ids;
    if (isNew && !muted) playPing();
  }, [visible, muted]);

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
