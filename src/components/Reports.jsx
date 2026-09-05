import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, TrendingUp, ShoppingBag, Receipt, UserPlus, UtensilsCrossed, CookingPot } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { useReports } from '@/hooks/useReports';
import SalesChart from '@/components/reports/SalesChart';

const RANGES = [
  { type: 'today', label: 'Today' },
  { type: 'yesterday', label: 'Yesterday' },
  { type: 'last7', label: '7 Days' },
  { type: 'last30', label: '30 Days' },
  { type: 'customDate', label: 'Custom' },
];

const SummaryCard = ({ icon: Icon, label, value, sub, tone }) => (
  <div className="rounded-2xl bg-card border border-border shadow-sm p-4">
    <div className="flex items-start justify-between gap-2">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${tone}`}>
        <Icon className="w-4 h-4" />
      </div>
    </div>
    <p className="text-2xl font-bold mt-2 tabular-nums">{value}</p>
    {sub && <p className="text-xs text-muted-foreground mt-1">{sub}</p>}
  </div>
);

// Proportional bar shared by the order-type and payment breakdowns.
const BreakdownRow = ({ label, count, value, total, symbol, tone }) => {
  const pct = total > 0 ? (value / total) * 100 : 0;
  return (
    <div>
      <div className="flex justify-between items-baseline text-sm">
        <span className="font-medium">{label}</span>
        <span className="tabular-nums font-semibold">{symbol}{value.toFixed(2)}</span>
      </div>
      <div className="flex items-center gap-2 mt-1.5">
        <div className="h-2 flex-1 rounded-full bg-muted overflow-hidden">
          <div className={`h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} />
        </div>
        <span className="text-[11px] text-muted-foreground tabular-nums w-20 text-right">
          {count} order{count === 1 ? '' : 's'} · {pct.toFixed(0)}%
        </span>
      </div>
    </div>
  );
};

const Reports = () => {
  const navigate = useNavigate();
  const { settings } = useShopSettings();
  const symbol = settings.currency.symbol;

  const [range, setRange] = useState(RANGES[0]);
  const [customDate, setCustomDate] = useState(new Date().toISOString().split('T')[0]);

  const customValues = useMemo(() => ({ customDate }), [customDate]);
  const {
    totalSales, totalOrders, averageOrderValue, newCustomers,
    byType, payments, topItems, series, loading, error, refetch,
  } = useReports(range.type, customValues);

  const typeTotal = byType.dine_in.value + byType.takeaway.value;
  const paymentTotal = payments.reduce((sum, p) => sum + p.value, 0);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <button
          onClick={() => navigate('/')}
          aria-label="Back to dashboard"
          className="shrink-0 w-10 h-10 rounded-full bg-card border border-border shadow-sm flex items-center justify-center active:scale-95 transition-transform"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <h1 className="text-[26px] font-bold tracking-tight">Reports</h1>
          <p className="text-sm text-muted-foreground">{range.label} · settled orders only</p>
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
        {RANGES.map((option) => (
          <button
            key={option.type}
            onClick={() => setRange(option)}
            className={`shrink-0 px-3.5 h-9 rounded-full text-xs font-semibold transition-colors ${
              range.type === option.type
                ? 'bg-primary text-primary-foreground'
                : 'bg-card border border-border text-muted-foreground'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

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
          <div className="grid grid-cols-2 gap-3">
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
          <div className="grid grid-cols-2 gap-3">
            <SummaryCard
              icon={TrendingUp} label="Total Sales" tone="bg-emerald-500/10 text-emerald-600"
              value={`${symbol}${totalSales.toFixed(2)}`}
              sub={`${range.label}`}
            />
            <SummaryCard
              icon={ShoppingBag} label="Total Orders" tone="bg-blue-500/10 text-blue-600"
              value={totalOrders}
              sub={totalOrders === 0 ? 'No sales yet' : 'settled'}
            />
            <SummaryCard
              icon={Receipt} label="Average Order" tone="bg-violet-500/10 text-violet-600"
              value={`${symbol}${averageOrderValue.toFixed(2)}`}
              sub="per settled order"
            />
            <SummaryCard
              icon={UserPlus} label="New Customers" tone="bg-amber-500/10 text-amber-600"
              value={newCustomers}
              sub="first seen in range"
            />
          </div>

          {totalOrders === 0 ? (
            <div className="rounded-2xl bg-card border border-border p-10 text-center">
              <Receipt className="w-10 h-10 mx-auto text-primary/50 mb-3" />
              <p className="font-semibold">No sales in this period</p>
              <p className="text-sm text-muted-foreground mt-1">Settle an order to see it reported here.</p>
            </div>
          ) : (
            <>
              <SalesChart series={series} currencySymbol={symbol} />

              <div className="rounded-2xl bg-card border border-border p-4 space-y-4">
                <h2 className="text-base font-bold">Sales Breakdown</h2>
                <BreakdownRow
                  label="Dine In" tone="bg-blue-500"
                  count={byType.dine_in.count} value={byType.dine_in.value}
                  total={typeTotal} symbol={symbol}
                />
                <BreakdownRow
                  label="Take Away" tone="bg-amber-500"
                  count={byType.takeaway.count} value={byType.takeaway.value}
                  total={typeTotal} symbol={symbol}
                />
              </div>

              <div className="rounded-2xl bg-card border border-border p-4 space-y-4">
                <h2 className="text-base font-bold">Payment Breakdown</h2>
                {payments.map((payment) => (
                  <BreakdownRow
                    key={payment.label} label={payment.label} tone="bg-primary"
                    count={payment.count} value={payment.value}
                    total={paymentTotal} symbol={symbol}
                  />
                ))}
              </div>

              <div className="rounded-2xl bg-card border border-border p-4">
                <h2 className="text-base font-bold mb-3">Top Selling Items</h2>
                <div className="space-y-3">
                  {topItems.slice(0, 10).map((item, index) => (
                    <div key={`${item.name}-${item.variant || ''}`} className="flex items-center gap-3">
                      <span className="w-6 h-6 shrink-0 rounded-lg bg-primary/10 text-primary text-xs font-bold flex items-center justify-center">
                        {index + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold truncate">
                          {item.name}
                          {item.variant && <span className="text-muted-foreground font-normal"> · {item.variant}</span>}
                        </p>
                        <p className="text-xs text-muted-foreground">{item.quantity} sold</p>
                      </div>
                      <span className="text-sm font-bold tabular-nums">{symbol}{item.value.toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
};

export default Reports;
