import React from 'react';
import SalesAreaChart from '@/components/shared/SalesAreaChart';

// Keep the axis readable however many points the range produced.
const axisLabels = (series) => {
  if (series.length <= 6) return series.map((point, i) => ({ key: i, label: point.label }));
  const step = Math.floor(series.length / 5);
  return series
    .map((point, i) => ({ key: i, label: point.label }))
    .filter((_, i) => i % step === 0)
    .slice(0, 6);
};

const SalesChart = ({ series, currencySymbol }) => {
  if (!series.length) return null;

  return (
    <div className="rounded-2xl bg-card border border-border p-4">
      <h2 className="text-base font-bold mb-3">Sales Trend</h2>
      <SalesAreaChart
        series={series}
        currencySymbol={currencySymbol}
        labels={axisLabels(series)}
        height={120}
        svgClassName="w-full h-32"
      />
    </div>
  );
};

export default SalesChart;
