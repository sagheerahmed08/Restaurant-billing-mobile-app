import React, { useId, useMemo, useState } from 'react';
import TabHighlight from '@/components/ui/tab-highlight';
import { AnimatedList, AnimatedListItem } from '@/components/ui/animated-list';
import { Link } from 'react-router-dom';
import {
  TrendingUp, ShoppingBag, Receipt, Award, Download, FileSpreadsheet, FileText,
  ChevronDown, Loader2, ShieldAlert, Banknote, Smartphone, Pencil, Ban, Wallet,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useToast } from '@/components/ui/use-toast';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { useAuth } from '@/contexts/AuthContext';
import { useReports } from '@/hooks/useReports';
import { buildFullSalesReportCsv, downloadCsvFile } from '@/lib/csvExport';
import { exportSalesWorkbookXlsx } from '@/lib/excelExport';
import { fetchAllAuditLogs } from '@/lib/auditExportFetch';
import { formatMoney } from '@/lib/format';
import { tapLight } from '@/lib/haptics';
import SalesChart from '@/components/reports/SalesChart';
import PeakTimingCard from '@/components/reports/PeakTimingCard';
import GrossNetCard from '@/components/reports/GrossNetCard';
import ChannelRatioCard from '@/components/reports/ChannelRatioCard';
import BackButton from '@/components/shared/BackButton';
import FilterPills from '@/components/shared/FilterPills';

const RANGES = [
  { type: 'today', label: 'Today' },
  { type: 'yesterday', label: 'Yesterday' },
  { type: 'last7', label: '7 Days' },
  { type: 'last30', label: '30 Days' },
  { type: 'customDate', label: 'Custom' },
];

const SummaryCard = ({ icon: Icon, label, value, sub, tone }) => (
  <div className="rounded-2xl bg-card border border-border shadow-sm p-4 min-w-0">
    <div className="flex items-start justify-between gap-2">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${tone}`}>
        <Icon className="w-4 h-4" />
      </div>
    </div>
    <p className="text-xl sm:text-2xl font-bold mt-2 tabular-nums truncate">{value}</p>
    {sub && <p className="text-xs text-muted-foreground mt-1 truncate">{sub}</p>}
  </div>
);

const BreakdownRow = ({ label, count, value, total, currency, tone }) => {
  const pct = total > 0 ? (value / total) * 100 : 0;
  return (
    <div>
      <div className="flex justify-between items-baseline text-sm">
        <span className="font-medium">{label}</span>
        <span className="tabular-nums font-semibold">{formatMoney(value, currency)}</span>
      </div>
      <div className="flex items-center gap-2 mt-1.5">
        <div className="h-2 flex-1 rounded-full bg-muted overflow-hidden">
          <div className={`h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} />
        </div>
        <span className="text-[11px] text-muted-foreground tabular-nums w-24 text-right shrink-0">
          {count} order{count === 1 ? '' : 's'} · {pct.toFixed(0)}%
        </span>
      </div>
    </div>
  );
};

const Reports = () => {
  const { settings } = useShopSettings();
  const { can, role } = useAuth();
  const { toast } = useToast();
  const symbol = settings.currency.symbol;

  const allow = (cap) => Boolean(role && can(cap));
  const canExport = allow('reports.export');
  const canAudit = allow('audit.view');

  const [range, setRange] = useState(RANGES[0]);
  const [customDate, setCustomDate] = useState(new Date().toISOString().split('T')[0]);
  const [itemSort, setItemSort] = useState('qty'); // 'qty' | 'revenue'
  const itemSortTabId = `item-sort-${useId()}`;
  const [exporting, setExporting] = useState(false);

  const customValues = useMemo(() => ({ customDate }), [customDate]);
  const {
    orders, cancelledOrders, editedOrders, items, startDate, endDate,
    grossSales, netSales, totalDiscounts, totalTax, salesBreakdown,
    cashTotal, digitalTotal, cashChangeReturned, totalCollected, cancelledTotal,
    totalOrders, averageOrderValue, newCustomers,
    channelRatio, peak, payments, topItems, topItemsByRevenue,
    mostSellingItem, topRevenueItem, series, loading, error, refetch,
  } = useReports(range.type, customValues);

  const displayedTopItems = itemSort === 'revenue' ? topItemsByRevenue : topItems;

  const handleExport = async (format) => {
    if (exporting) return;
    tapLight();
    const hasData = orders.length > 0 || cancelledOrders.length > 0 || items.length > 0;
    if (!hasData && !canAudit) {
      toast({ title: 'Nothing to export', description: 'No settled or cancelled bills in this date range.' });
      return;
    }

    setExporting(true);
    try {
      let auditLogs = null;
      if (canAudit) {
        try {
          auditLogs = await fetchAllAuditLogs({
            startIso: startDate ? startDate.toISOString() : null,
            endIso: endDate ? endDate.toISOString() : null,
          });
        } catch {
          auditLogs = [];
        }
      }

      const payload = {
        shopName: settings.shopName,
        gstNo: settings.gstNo,
        rangeLabel: range.type === 'customDate' && customDate ? customDate : range.label,
        currencyCode: settings.currency?.name || 'INR',
        orders,
        cancelledOrders,
        editedOrders,
        items,
        grossSales,
        totalDiscounts,
        netSales,
        totalTax,
        totalCollected,
        totalOrders,
        averageOrderValue,
        cashTotal,
        digitalTotal,
        cashChangeReturned,
        cancelledTotal,
        newCustomers,
        channelRatio,
        peak,
        payments,
        topItems,
        mostSellingItem,
        topRevenueItem,
        auditLogs,
      };

      const stamp = range.type === 'customDate' ? (customDate || 'custom') : range.type;
      if (format === 'xlsx') {
        await exportSalesWorkbookXlsx(payload, `digidine-audit-report-${stamp}.xlsx`);
        toast({
          title: 'Excel workbook exported',
          description: `Multi-sheet audit workbook (${orders.length + cancelledOrders.length} orders) ready.`,
        });
      } else {
        const csv = buildFullSalesReportCsv(payload);
        await downloadCsvFile(csv, `digidine-audit-report-${stamp}.csv`);
        toast({
          title: 'Audit CSV exported',
          description: `Complete report with ${orders.length + cancelledOrders.length} orders and line items saved.`,
        });
      }
    } catch (err) {
      toast({
        title: 'Export failed',
        description: err?.message || 'Could not generate report file.',
        variant: 'destructive',
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <BackButton fallback="/" label="Back" />
          <div className="min-w-0">
            <h1 className="text-[26px] font-bold tracking-tight">Reports</h1>
            <p className="text-sm text-muted-foreground truncate">{range.label} · settled orders only</p>
          </div>
        </div>
        {canExport && !loading && !error && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" disabled={exporting} className="shrink-0">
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
                  <p className="text-sm font-medium">Excel Workbook (.xlsx)</p>
                  <p className="text-[11px] text-muted-foreground">Multi-sheet: Summary, Orders, Items, Audit</p>
                </div>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleExport('csv')}>
                <FileText className="w-4 h-4 mr-2 text-primary shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-medium">Full Audit CSV (.csv)</p>
                  <p className="text-[11px] text-muted-foreground">All metrics, itemized lines &amp; audit trail</p>
                </div>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      <FilterPills
        ariaLabel="Report date range"
        value={range.type}
        onChange={(type) => {
          const found = RANGES.find((r) => r.type === type);
          if (found) setRange(found);
        }}
        options={RANGES.map((option) => ({ value: option.type, label: option.label, tone: 'blue' }))}
      />

      {range.type === 'customDate' && (
        <Input
          type="date"
          value={customDate}
          onChange={(event) => setCustomDate(event.target.value)}
          className="h-11 rounded-xl"
        />
      )}

      {loading && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[1, 2, 3, 4].map((n) => <div key={n} className="h-24 rounded-2xl bg-muted animate-pulse" />)}
          </div>
          <div className="h-40 rounded-2xl bg-muted animate-pulse" />
        </div>
      )}

      {!loading && error && (
        <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-5 text-sm">
          <p className="font-semibold">Couldn’t load reports</p>
          <p className="mt-1 text-muted-foreground">{error}</p>
          <Button variant="outline" className="mt-3" onClick={refetch}>Retry</Button>
        </div>
      )}

      {!loading && !error && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <SummaryCard
              icon={Wallet} label="Total Collected" tone="bg-emerald-500/10 text-emerald-600"
              value={formatMoney(totalCollected, settings.currency)}
              sub={totalOrders > 0 ? `${formatMoney(netSales, settings.currency)} net + tax` : range.label}
            />
            <SummaryCard
              icon={TrendingUp} label="Net Sales" tone="bg-primary/10 text-primary"
              value={formatMoney(netSales, settings.currency)}
              sub={grossSales > 0 ? `Gross ${formatMoney(grossSales, settings.currency)}` : 'Excl. tax'}
            />
            <SummaryCard
              icon={ShoppingBag} label="Total Orders" tone="bg-blue-500/10 text-blue-600"
              value={totalOrders}
              sub={
                totalOrders === 0
                  ? `${newCustomers} new customer${newCustomers === 1 ? '' : 's'}`
                  : `Avg ${formatMoney(averageOrderValue, settings.currency)} · ${newCustomers} new`
              }
            />
            <SummaryCard
              icon={Award} label="Most Selling Item" tone="bg-amber-500/10 text-amber-600"
              value={mostSellingItem ? mostSellingItem.name : '—'}
              sub={
                mostSellingItem
                  ? `${mostSellingItem.quantity} sold · ${formatMoney(mostSellingItem.value, settings.currency)}`
                  : 'No items sold'
              }
            />
          </div>

          {totalOrders === 0 && (!canAudit || cancelledOrders.length === 0) ? (
            <div className="rounded-2xl bg-card border border-border p-10 text-center">
              <Receipt className="w-10 h-10 mx-auto text-primary/50 mb-3" />
              <p className="font-semibold">No sales in this period</p>
              <p className="text-sm text-muted-foreground mt-1">Settle an order to see it reported here.</p>
            </div>
          ) : (
            <>
              {totalOrders > 0 && (
                <>
                  <SalesChart series={series} currencySymbol={symbol} />

                  <PeakTimingCard peak={peak} currency={settings.currency} />

                  <GrossNetCard salesBreakdown={salesBreakdown} currency={settings.currency} />

                  <ChannelRatioCard channelRatio={channelRatio} currency={settings.currency} />

                  <section className="rounded-2xl bg-card border border-border p-4 space-y-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <h2 className="text-base font-bold">All Payment Collections</h2>
                      <span className="text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {formatMoney(totalCollected, settings.currency)}
                      </span>
                    </div>
                    {payments.map((payment) => (
                      <BreakdownRow
                        key={payment.label} label={payment.label} tone="bg-primary"
                        count={payment.count} value={payment.value}
                        total={totalCollected} currency={settings.currency}
                      />
                    ))}
                    {cashChangeReturned > 0 && (
                      <p className="text-[11px] text-muted-foreground pt-1 border-t border-border tabular-nums">
                        Includes {formatMoney(cashChangeReturned, settings.currency)} change returned on cash bills
                      </p>
                    )}
                  </section>

                  <section className="rounded-2xl bg-card border border-border p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-base font-bold">Top Selling Items</h2>
                      <div
                        role="group"
                        aria-label="Sort top selling items"
                        className="inline-flex rounded-lg border border-border bg-muted/50 p-0.5 text-[11px] font-semibold"
                      >
                        {[
                          { id: 'qty', label: 'By Qty' },
                          { id: 'revenue', label: 'By Revenue' },
                        ].map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => { tapLight(); setItemSort(opt.id); }}
                            aria-pressed={itemSort === opt.id}
                            className={`relative isolate px-2.5 py-1 rounded-md transition-colors ${
                              itemSort === opt.id
                                ? 'text-foreground'
                                : 'text-muted-foreground hover:text-foreground'
                            }`}
                          >
                            {itemSort === opt.id && (
                              <TabHighlight layoutId={itemSortTabId} className="rounded-md bg-background shadow-sm" />
                            )}
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {topRevenueItem && mostSellingItem && topRevenueItem.name !== mostSellingItem.name && (
                      <p className="text-xs text-muted-foreground bg-muted/40 rounded-xl px-3 py-2">
                        Highest revenue: <strong className="text-foreground">{topRevenueItem.name}</strong>{' '}
                        <span className="tabular-nums">({formatMoney(topRevenueItem.value, settings.currency)})</span>
                      </p>
                    )}

                    {/* Switching By Qty / By Revenue re-ranks the list; each
                        row slides to its new rank so the change is readable. */}
                    <AnimatedList className="space-y-3">
                      {displayedTopItems.slice(0, 10).map((item, index) => (
                        <AnimatedListItem key={`${item.name}-${item.variant || ''}`} className="flex items-center gap-3">
                          <span className="w-6 h-6 shrink-0 rounded-lg bg-primary/10 text-primary text-xs font-bold flex items-center justify-center">
                            {index + 1}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold truncate">
                              {item.name}
                              {item.variant && <span className="text-muted-foreground font-normal"> · {item.variant}</span>}
                            </p>
                            <p className="text-xs text-muted-foreground tabular-nums">
                              {item.quantity} sold · {item.sharePct.toFixed(0)}% of item sales
                            </p>
                          </div>
                          <span className="text-sm font-bold tabular-nums">{formatMoney(item.value, settings.currency)}</span>
                        </AnimatedListItem>
                      ))}
                    </AnimatedList>
                  </section>
                </>
              )}

              {canAudit && (
                <section className="rounded-2xl bg-card border border-border p-4 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-primary" />
                      <h2 className="text-base font-bold">Register &amp; Shift Audit</h2>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-medium text-muted-foreground">{range.label}</span>
                      <Link
                        to="/settings/audit"
                        className="text-[11px] font-semibold text-primary hover:underline"
                      >
                        Security log
                      </Link>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl bg-emerald-500/8 border border-emerald-500/20 p-3">
                      <p className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5">
                        <Banknote className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        Cash in Drawer
                      </p>
                      <p className="text-lg font-bold tabular-nums mt-1">{formatMoney(cashTotal, settings.currency)}</p>
                    </div>
                    <div className="rounded-xl bg-blue-500/8 border border-blue-500/20 p-3">
                      <p className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5">
                        <Smartphone className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        UPI &amp; Card
                      </p>
                      <p className="text-lg font-bold tabular-nums mt-1">{formatMoney(digitalTotal, settings.currency)}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-xl bg-muted/50 px-3 py-2 flex items-center justify-between">
                      <span className="text-muted-foreground">Discounts given</span>
                      <span className="font-semibold tabular-nums">{formatMoney(totalDiscounts, settings.currency)}</span>
                    </div>
                    <div className="rounded-xl bg-muted/50 px-3 py-2 flex items-center justify-between">
                      <span className="text-muted-foreground">Tax collected</span>
                      <span className="font-semibold tabular-nums">{formatMoney(totalTax, settings.currency)}</span>
                    </div>
                  </div>

                  {(editedOrders.length > 0 || cancelledOrders.length > 0) ? (
                    <div className="space-y-2.5 pt-1">
                      {editedOrders.length > 0 && (
                        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 space-y-1.5">
                          <p className="text-xs font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                            <Pencil className="w-3.5 h-3.5" />
                            {editedOrders.length} Edited Settled Invoice{editedOrders.length === 1 ? '' : 's'}
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {editedOrders.slice(0, 6).map((o) => (
                              <Link
                                key={o.id}
                                to={`/orders/invoice/${encodeURIComponent(o.invoice_number)}`}
                                className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-background/80 border border-border hover:border-primary"
                              >
                                {o.invoice_number} · {formatMoney(o.total_amount, settings.currency)}
                              </Link>
                            ))}
                          </div>
                        </div>
                      )}

                      {cancelledOrders.length > 0 && (
                        <div className="rounded-xl border border-destructive/25 bg-destructive/5 p-3 space-y-1.5">
                          <p className="text-xs font-semibold text-destructive flex items-center gap-1.5">
                            <Ban className="w-3.5 h-3.5" />
                            {cancelledOrders.length} Closed Without Charge ({formatMoney(cancelledTotal, settings.currency)})
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {cancelledOrders.slice(0, 6).map((o) => (
                              o.invoice_number ? (
                                <Link
                                  key={o.id}
                                  to={`/orders/invoice/${encodeURIComponent(o.invoice_number)}`}
                                  className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-background/80 border border-border hover:border-primary"
                                >
                                  {o.invoice_number}
                                </Link>
                              ) : (
                                <span
                                  key={o.id}
                                  className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-background/80 border border-border"
                                >
                                  {o.customer_name || `${o.order_type === 'takeaway' ? 'Take Away' : 'Dine In'} #${o.id.slice(0, 6)}`}
                                </span>
                              )
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      No edited settled invoices or cancelled orders in this period.
                    </p>
                  )}
                </section>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
};

export default Reports;
