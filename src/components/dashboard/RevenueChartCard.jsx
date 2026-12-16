import React from 'react';
import SalesAreaChart from '@/components/shared/SalesAreaChart';

const HOUR_LABELS = [0, 6, 12, 18, 23];

const formatHour = (h) => (h === 0 ? '12 AM' : h === 12 ? '12 PM' : h > 12 ? `${h - 12} PM` : `${h} AM`);

const RevenueChartCard = ({ currencySymbol, todaysRevenue, revenueChangePct, hourlyRevenue, onViewAll }) => {
  const series = hourlyRevenue.map((value, hour) => ({
    value,
    label: formatHour(hour),
  }));
  const labels = HOUR_LABELS.map((h) => ({ key: h, label: formatHour(h) }));

  return (
    <div className="rounded-[22px] bg-card border border-border/70 shadow-sm p-4 mt-3">
      <div className="flex items-center justify-between mb-1">
        <h2 className="text-base font-bold text-foreground">Revenue Overview</h2>
        <button onClick={onViewAll} className="text-xs font-semibold text-primary px-2 py-2 -my-2 -mr-2 rounded-lg tap-safe press">View All</button>
      </div>
      <div className="flex items-baseline gap-2 mb-3">
        <p className="text-xl font-bold text-foreground">{currencySymbol}{todaysRevenue.toFixed(2)}</p>
        <p className={`text-xs font-medium ${revenueChangePct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'}`}>
          {revenueChangePct >= 0 ? '▲' : '▼'} {Math.abs(revenueChangePct).toFixed(1)}% vs yesterday
        </p>
      </div>

      <SalesAreaChart
        series={series}
        currencySymbol={currencySymbol}
        labels={labels}
        height={110}
        svgClassName="w-full h-28"
      />
    </div>
  );
};

export default RevenueChartCard;
