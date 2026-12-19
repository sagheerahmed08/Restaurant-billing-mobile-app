import React from 'react';
import { Clock, Calendar } from 'lucide-react';
import { formatMoney } from '@/lib/format';

const PeakTimingCard = ({ peak, currency }) => {
  if (!peak?.peakHour) return null;

  const { isMultiDay, peakHour, peakWeekday, bestDate, hourlyActivity } = peak;

  return (
    <section className="rounded-2xl bg-card border border-border p-4 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold">Peak Sales Timing</h2>
        <span className="text-[11px] font-medium text-muted-foreground">
          {isMultiDay ? 'By hour & day' : 'Hourly activity'}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="rounded-xl bg-primary/8 border border-primary/20 p-3">
          <p className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-primary shrink-0" />
            Peak Hour
          </p>
          <p className="text-base font-bold mt-1 tabular-nums">{peakHour.label}</p>
          <p className="text-xs text-muted-foreground mt-0.5 tabular-nums">
            {peakHour.count} order{peakHour.count === 1 ? '' : 's'} · {formatMoney(peakHour.value, currency)}
          </p>
        </div>

        <div className="rounded-xl bg-violet-500/8 border border-violet-500/20 p-3">
          <p className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
            {isMultiDay ? 'Peak Day' : 'Selected Day'}
          </p>
          <p className="text-base font-bold mt-1 truncate">
            {peakWeekday?.name || '—'}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5 tabular-nums truncate">
            {isMultiDay && bestDate
              ? `Best date: ${bestDate.label} (${formatMoney(bestDate.value, currency)})`
              : `${peakWeekday?.count || 0} order${peakWeekday?.count === 1 ? '' : 's'} · ${formatMoney(peakWeekday?.value || 0, currency)}`}
          </p>
        </div>
      </div>

      <div className="space-y-1.5">
        <div
          className="h-12 flex items-end gap-[3px]"
          role="img"
          aria-label={`24-hour sales activity peaking at ${peakHour.label}`}
        >
          {hourlyActivity.map((slot) => {
            const isPeak = slot.hour === peakHour.hour;
            const heightPct = slot.count > 0 ? Math.max(16, Math.round(slot.intensity * 100)) : 8;
            return (
              <div
                key={slot.hour}
                title={`${slot.label}: ${slot.count} order(s), ${formatMoney(slot.value, currency)}`}
                className={`flex-1 rounded-t-sm transition-colors ${
                  isPeak
                    ? 'bg-primary'
                    : slot.count > 0
                      ? 'bg-primary/40'
                      : 'bg-muted'
                }`}
                style={{ height: `${heightPct}%` }}
              />
            );
          })}
        </div>
        <div className="flex justify-between text-[10px] text-muted-foreground tabular-nums">
          <span>12a</span>
          <span>6a</span>
          <span>12p</span>
          <span>6p</span>
          <span>11p</span>
        </div>
      </div>
    </section>
  );
};

export default PeakTimingCard;
