import React, { useState } from 'react';
import { smoothPath } from '@/lib/chart';

const WIDTH = 300;
const HEIGHT = 120;

// Keep the axis readable however many points the range produced.
const axisLabels = (series) => {
  if (series.length <= 6) return series.map((point, i) => ({ ...point, i }));
  const step = Math.floor(series.length / 5);
  return series.map((point, i) => ({ ...point, i })).filter((_, i) => i % step === 0).slice(0, 6);
};

const SalesChart = ({ series, currencySymbol }) => {
  const [active, setActive] = useState(null);

  if (!series.length) return null;

  const max = Math.max(...series.map((point) => point.value), 1) * 1.15;
  const points = series.map((point, i) => ({
    ...point,
    i,
    x: series.length === 1 ? WIDTH / 2 : (i / (series.length - 1)) * WIDTH,
    y: HEIGHT - (point.value / max) * HEIGHT,
  }));

  const line = smoothPath(points);
  const area = line ? `${line} L ${WIDTH} ${HEIGHT} L 0 ${HEIGHT} Z` : '';
  const shown = active !== null ? points[active] : points.reduce((a, b) => (b.value > a.value ? b : a), points[0]);

  return (
    <div className="rounded-2xl bg-card border border-border p-4">
      <h2 className="text-base font-bold mb-3">Sales Trend</h2>
      <div className="relative">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="w-full h-32"
          preserveAspectRatio="none"
          onMouseLeave={() => setActive(null)}
        >
          <defs>
            <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity="0.28" />
              <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0, 0.33, 0.66, 1].map((f) => (
            <line key={f} x1="0" x2={WIDTH} y1={HEIGHT * f} y2={HEIGHT * f} stroke="hsl(var(--border))" strokeWidth="1" />
          ))}
          {area && <path d={area} fill="url(#salesFill)" />}
          {line && <path d={line} fill="none" stroke="hsl(var(--primary))" strokeWidth="2.5" strokeLinecap="round" />}
          {shown && shown.value > 0 && (
            <circle cx={shown.x} cy={shown.y} r="4" fill="hsl(var(--primary))" stroke="white" strokeWidth="2" />
          )}
          {points.map((point) => (
            <rect
              key={point.i}
              x={point.x - (WIDTH / points.length) / 2}
              y="0"
              width={WIDTH / points.length}
              height={HEIGHT}
              fill="transparent"
              onMouseEnter={() => setActive(point.i)}
            />
          ))}
        </svg>
        {shown && shown.value > 0 && (
          <div
            className="absolute -top-1 px-2 py-1 rounded-lg bg-foreground text-background text-[10px] font-semibold shadow-md pointer-events-none -translate-x-1/2"
            style={{ left: `${(shown.x / WIDTH) * 100}%` }}
          >
            {currencySymbol}{shown.value.toFixed(2)}
          </div>
        )}
      </div>
      <div className="flex justify-between mt-1 text-[10px] text-muted-foreground">
        {axisLabels(series).map((point) => <span key={point.i}>{point.label}</span>)}
      </div>
    </div>
  );
};

export default SalesChart;
