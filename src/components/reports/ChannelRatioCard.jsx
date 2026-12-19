import React from 'react';
import { formatMoney } from '@/lib/format';

const ChannelRatioCard = ({ channelRatio, currency }) => {
  if (!channelRatio || channelRatio.totalCount === 0) return null;

  const { byType, revenueRatioText, countRatioText } = channelRatio;
  const dine = byType.dine_in;
  const takeaway = byType.takeaway;

  return (
    <section className="rounded-2xl bg-card border border-border p-4 space-y-3.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2 className="text-base font-bold">Dine-In vs Takeaway Ratio</h2>
        <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-muted text-foreground tabular-nums">
          Orders {countRatioText}
        </span>
      </div>

      {/* Unified stacked revenue ratio bar */}
      <div className="space-y-1.5">
        <div
          className="h-3 w-full rounded-full bg-muted overflow-hidden flex"
          role="img"
          aria-label={`Dine In ${dine.revenuePct.toFixed(0)}% vs Take Away ${takeaway.revenuePct.toFixed(0)}% of revenue`}
        >
          {dine.revenuePct > 0 && (
            <div
              className="h-full bg-blue-500 transition-all"
              style={{ width: `${dine.revenuePct}%` }}
            />
          )}
          {takeaway.revenuePct > 0 && (
            <div
              className="h-full bg-amber-500 transition-all"
              style={{ width: `${takeaway.revenuePct}%` }}
            />
          )}
        </div>
        <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
          <span>Revenue ratio: <strong className="text-foreground">{revenueRatioText}</strong></span>
          <span>
            {dine.revenuePct.toFixed(0)}% / {takeaway.revenuePct.toFixed(0)}%
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-xl bg-blue-500/8 border border-blue-500/20 p-3 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
            <span>Dine In</span>
          </div>
          <p className="text-base font-bold tabular-nums">{formatMoney(dine.value, currency)}</p>
          <p className="text-[11px] text-muted-foreground tabular-nums">
            {dine.count} order{dine.count === 1 ? '' : 's'} ({dine.countPct.toFixed(0)}%) · Avg {formatMoney(dine.aov, currency)}
          </p>
        </div>

        <div className="rounded-xl bg-amber-500/8 border border-amber-500/20 p-3 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
            <span>Take Away</span>
          </div>
          <p className="text-base font-bold tabular-nums">{formatMoney(takeaway.value, currency)}</p>
          <p className="text-[11px] text-muted-foreground tabular-nums">
            {takeaway.count} order{takeaway.count === 1 ? '' : 's'} ({takeaway.countPct.toFixed(0)}%) · Avg {formatMoney(takeaway.aov, currency)}
          </p>
        </div>
      </div>
    </section>
  );
};

export default ChannelRatioCard;
