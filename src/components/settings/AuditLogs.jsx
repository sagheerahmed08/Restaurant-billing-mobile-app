import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { ShieldCheck, RefreshCw, AlertTriangle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import BackButton from '@/components/shared/BackButton';
import FilterPills from '@/components/shared/FilterPills';

const PAGE_SIZE = 25;

const CATEGORIES = [
  { value: 'all', label: 'All' },
  { value: 'auth.', label: 'Auth' },
  { value: 'invoice.', label: 'Invoices' },
  { value: 'staff.', label: 'Staff' },
  { value: 'pos.', label: 'POS PIN' },
];

const EVENT_LABELS = {
  'auth.signed_in': { label: 'Signed in', tone: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' },
  'auth.signed_out': { label: 'Signed out', tone: 'bg-muted text-muted-foreground' },
  'auth.password_changed': { label: 'Password changed', tone: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' },
  'staff.created': { label: 'Staff created', tone: 'bg-blue-500/15 text-blue-700 dark:text-blue-300' },
  'staff.owner_updated': { label: 'Owner email updated', tone: 'bg-violet-500/15 text-violet-700 dark:text-violet-300' },
  'pos.pin_set': { label: 'POS PIN updated', tone: 'bg-blue-500/15 text-blue-700 dark:text-blue-300' },
  'pos.pin_verified': { label: 'POS unlocked', tone: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' },
  'pos.pin_failed': { label: 'PIN failed', tone: 'bg-destructive/15 text-destructive' },
  'invoice.edited': { label: 'Invoice edited', tone: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' },
  'invoice.deleted': { label: 'Invoice deleted', tone: 'bg-destructive/15 text-destructive' },
};

const formatMeta = (meta) => {
  if (!meta || typeof meta !== 'object') return '';
  const parts = [];
  if (meta.invoice_number) parts.push(`Invoice ${meta.invoice_number}`);
  if (meta.new_total !== undefined) parts.push(`New total ${meta.new_total}`);
  if (meta.role) parts.push(`Role: ${meta.role}`);
  if (meta.attempts) parts.push(`Attempt #${meta.attempts}`);
  if (meta.new_email) parts.push(`To ${meta.new_email}`);
  return parts.join(' · ');
};

const AuditLogs = () => {
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [category, setCategory] = useState('all');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  const fetchLogs = useCallback(async (pageIndex = 0, append = false) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError('');

    let query = supabase
      .from('audit_log')
      .select('id, event_type, actor_email, target_email, metadata, created_at', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(pageIndex * PAGE_SIZE, pageIndex * PAGE_SIZE + PAGE_SIZE - 1);

    if (category !== 'all') {
      query = query.like('event_type', `${category}%`);
    }

    const { data, error: queryError, count } = await query;
    if (queryError) {
      setError(queryError.message || 'Could not load security audit logs.');
      if (!append) setRows([]);
    } else {
      setRows((prev) => (append ? [...prev, ...(data || [])] : data || []));
      setTotal(count ?? 0);
      setPage(pageIndex);
    }

    setLoading(false);
    setLoadingMore(false);
  }, [category]);

  useEffect(() => {
    fetchLogs(0, false);
  }, [fetchLogs]);

  const hasMore = useMemo(() => rows.length < total, [rows.length, total]);

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <BackButton fallback="/settings" label="Back" />
          <div className="min-w-0">
            <h1 className="text-[26px] font-bold tracking-tight truncate">Audit Logs</h1>
            <p className="text-sm text-muted-foreground">
              {loading ? 'Loading…' : `${total} security & invoice event${total === 1 ? '' : 's'}`}
            </p>
          </div>
        </div>
        <Button variant="outline" size="icon" onClick={() => fetchLogs(0, false)} aria-label="Refresh logs" className="h-10 w-10 rounded-xl shrink-0">
          <RefreshCw className="w-4 h-4" />
        </Button>
      </div>

      <FilterPills
        ariaLabel="Filter audit events"
        value={category}
        onChange={setCategory}
        options={CATEGORIES.map((c) => ({ ...c, tone: 'blue' }))}
      />

      {loading && (
        <div className="space-y-2.5">
          {[1, 2, 3, 4].map((n) => <div key={n} className="h-16 rounded-2xl bg-muted animate-pulse" />)}
        </div>
      )}

      {!loading && error && (
        <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-5 text-sm space-y-2">
          <p className="font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-destructive" />
            Couldn’t load audit logs
          </p>
          <p className="text-muted-foreground">{error}</p>
          <Button variant="outline" size="sm" onClick={() => fetchLogs(0, false)}>Retry</Button>
        </div>
      )}

      {!loading && !error && rows.length === 0 && (
        <div className="rounded-2xl bg-card border border-border p-10 text-center">
          <ShieldCheck className="w-10 h-10 mx-auto text-primary/50 mb-3" />
          <p className="font-semibold">No audit events recorded</p>
          <p className="text-sm text-muted-foreground mt-1">Sign-ins, staff changes, PIN events, and invoice edits appear here.</p>
        </div>
      )}

      {!loading && !error && rows.length > 0 && (
        <div className="space-y-2">
          {rows.map((row) => {
            const meta = EVENT_LABELS[row.event_type] || {
              label: row.event_type,
              tone: 'bg-muted text-foreground',
            };
            const detail = formatMeta(row.metadata);
            return (
              <div key={row.id} className="rounded-2xl bg-card border border-border p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${meta.tone}`}>
                    {meta.label}
                  </span>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {new Date(row.created_at).toLocaleString()}
                  </span>
                </div>
                <p className="text-xs text-foreground truncate">
                  Actor: <span className="font-medium">{row.actor_email || 'System'}</span>
                  {row.target_email && ` → ${row.target_email}`}
                </p>
                {detail && <p className="text-[11px] text-muted-foreground tabular-nums">{detail}</p>}
              </div>
            );
          })}

          {hasMore && (
            <Button
              variant="outline"
              disabled={loadingMore}
              onClick={() => fetchLogs(page + 1, true)}
              className="w-full h-11 rounded-xl"
            >
              {loadingMore ? 'Loading…' : 'Load more'}
            </Button>
          )}
        </div>
      )}
    </motion.div>
  );
};

export default AuditLogs;
