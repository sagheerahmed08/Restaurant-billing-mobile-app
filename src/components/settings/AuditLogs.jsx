import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ShieldCheck, RefreshCw, AlertTriangle, Download, FileSpreadsheet, FileText, ChevronDown, Loader2,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import BackButton from '@/components/shared/BackButton';
import FilterPills from '@/components/shared/FilterPills';
import { AUDIT_EVENT_LABELS, formatAuditMetadata } from '@/lib/exportBuilders';
import { buildAuditLogsCsv, downloadCsvFile } from '@/lib/csvExport';
import { exportAuditWorkbookXlsx } from '@/lib/excelExport';
import { fetchAllAuditLogs, fetchAuditExceptionsAndStaff } from '@/lib/auditExportFetch';
import { tapLight } from '@/lib/haptics';

const PAGE_SIZE = 25;

const CATEGORIES = [
  { value: 'all', label: 'All' },
  { value: 'auth.', label: 'Auth' },
  { value: 'invoice.', label: 'Invoices' },
  { value: 'staff.', label: 'Staff' },
  { value: 'pos.', label: 'POS PIN' },
];

const AuditLogs = () => {
  const { settings } = useShopSettings();
  const { toast } = useToast();
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [category, setCategory] = useState('all');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [exporting, setExporting] = useState(false);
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

  const handleExport = async (format) => {
    if (exporting) return;
    tapLight();
    setExporting(true);
    try {
      const [allLogs, extras] = await Promise.all([
        fetchAllAuditLogs({ category }),
        fetchAuditExceptionsAndStaff().catch(() => ({ editedOrders: [], cancelledOrders: [], staffList: [] })),
      ]);

      const categoryLabel = CATEGORIES.find((c) => c.value === category)?.label || 'All';
      const payload = {
        shopName: settings.shopName,
        gstNo: settings.gstNo,
        categoryLabel,
        logs: allLogs,
        editedOrders: extras.editedOrders,
        cancelledOrders: extras.cancelledOrders,
        staffList: extras.staffList,
      };

      const stamp = new Date().toISOString().slice(0, 10);
      const slug = category === 'all' ? 'all' : category.replace('.', '');
      if (format === 'xlsx') {
        await exportAuditWorkbookXlsx(payload, `digidine-audit-${slug}-${stamp}.xlsx`);
        toast({
          title: 'Audit workbook exported',
          description: `${allLogs.length} security events, invoice exceptions & staff snapshot saved.`,
        });
      } else {
        const csv = buildAuditLogsCsv(payload);
        await downloadCsvFile(csv, `digidine-audit-${slug}-${stamp}.csv`);
        toast({
          title: 'Audit CSV exported',
          description: `${allLogs.length} security events and audit snapshot saved.`,
        });
      }
    } catch (err) {
      toast({
        title: 'Export failed',
        description: err?.message || 'Could not export audit logs.',
        variant: 'destructive',
      });
    } finally {
      setExporting(false);
    }
  };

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
        <div className="flex items-center gap-2 shrink-0">
          {!loading && !error && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" disabled={exporting} className="h-10 rounded-xl">
                  {exporting ? (
                    <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4 mr-1.5" />
                  )}
                  {exporting ? 'Exporting…' : 'Export'}
                  <ChevronDown className="w-3.5 h-3.5 ml-1 opacity-70" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuItem onClick={() => handleExport('xlsx')}>
                  <FileSpreadsheet className="w-4 h-4 mr-2 text-emerald-600 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium">Audit Workbook (.xlsx)</p>
                    <p className="text-[11px] text-muted-foreground">Summary, Events, Exceptions &amp; Staff</p>
                  </div>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleExport('csv')}>
                  <FileText className="w-4 h-4 mr-2 text-primary shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium">Audit CSV (.csv)</p>
                    <p className="text-[11px] text-muted-foreground">Complete audit extract for spreadsheets</p>
                  </div>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <Button variant="outline" size="icon" onClick={() => fetchLogs(0, false)} aria-label="Refresh logs" className="h-10 w-10 rounded-xl shrink-0">
            <RefreshCw className="w-4 h-4" />
          </Button>
        </div>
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
            const meta = AUDIT_EVENT_LABELS[row.event_type] || {
              label: row.event_type,
              tone: 'bg-muted text-foreground',
            };
            const detail = formatAuditMetadata(row.metadata);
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
