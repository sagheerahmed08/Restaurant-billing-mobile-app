import React from 'react';
import { formatMoney } from '@/lib/format';

const GrossNetCard = ({ salesBreakdown, currency }) => {
  if (!salesBreakdown) return null;

  const {
    grossSales,
    discounts,
    netSales,
    taxCollected,
    totalCollected,
    discountRatePct,
  } = salesBreakdown;

  return (
    <section className="rounded-2xl bg-card border border-border p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold">Gross &amp; Net Sales</h2>
        {discounts > 0 && (
          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-300 tabular-nums">
            {discountRatePct.toFixed(1)}% avg discount
          </span>
        )}
      </div>

      <div className="space-y-2 text-sm">
        <div className="flex items-center justify-between gap-3">
          <span className="text-muted-foreground">Gross Sales (Menu Total)</span>
          <span className="font-medium tabular-nums">{formatMoney(grossSales, currency)}</span>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="text-muted-foreground">Discounts Given</span>
          <span className="font-medium tabular-nums text-amber-600 dark:text-amber-400">
            −{formatMoney(discounts, currency)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-border">
          <span className="font-semibold">Net Sales (Excl. Tax)</span>
          <span className="font-bold tabular-nums">{formatMoney(netSales, currency)}</span>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="text-muted-foreground">Tax Collected</span>
          <span className="font-medium tabular-nums">+{formatMoney(taxCollected, currency)}</span>
        </div>

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-border">
          <span className="font-bold">Total Collected (Incl. Tax)</span>
          <span className="text-base font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatMoney(totalCollected, currency)}
          </span>
        </div>
      </div>
    </section>
  );
};

export default GrossNetCard;
