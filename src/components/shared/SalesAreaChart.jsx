import React, { useId, useState } from 'react';
import { smoothPath } from '@/lib/chart';

/**
 * Shared SVG area chart with pointer, touch, and keyboard tooltip selection.
 * Used by both Dashboard (`RevenueChartCard`) and Reports (`SalesChart`).
 */
const SalesAreaChart = ({
  series,
  currencySymbol,
  labels,
  width = 300,
  height = 120,
  svgClassName = 'w-full h-32',
}) => {
  const [active, setActive] = useState(null);
  const gradientId = useId();

  if (!series.length) return null;

  const max = Math.max(...series.map((point) => point.value), 1) * 1.15;
  const points = series.map((point, i) => ({
    ...point,
    i,
    x: series.length === 1 ? width / 2 : (i / (series.length - 1)) * width,
    y: height - (point.value / max) * height,
  }));

  const line = smoothPath(points);
  const area = line ? `${line} L ${width} ${height} L 0 ${height} Z` : '';
  const shown = active !== null
    ? points[active]
    : points.reduce((a, b) => (b.value > a.value ? b : a), points[0]);
  const showDot = shown && shown.value > 0;
  const colWidth = width / points.length;

  return (
    <div>
      <div className="relative">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className={svgClassName}
          preserveAspectRatio="none"
          onMouseLeave={() => setActive(null)}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity="0.28" />
              <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0, 0.33, 0.66, 1].map((f) => (
            <line key={f} x1="0" x2={width} y1={height * f} y2={height * f} stroke="hsl(var(--border))" strokeOpacity="0.7" strokeWidth="1" />
          ))}
          {area && <path d={area} fill={`url(#${gradientId})`} />}
          {line && <path d={line} fill="none" stroke="hsl(var(--primary))" strokeWidth="2.5" strokeLinecap="round" />}
          {showDot && (
            <circle cx={shown.x} cy={shown.y} r="4" fill="hsl(var(--primary))" stroke="hsl(var(--card))" strokeWidth="2" />
          )}
          {points.map((point) => (
            <rect
              key={point.i}
              x={point.x - colWidth / 2}
              y="0"
              width={colWidth}
              height={height}
              fill="transparent"
              tabIndex={0}
              role="button"
              aria-label={`${point.label}: ${currencySymbol}${point.value.toFixed(2)}`}
              onMouseEnter={() => setActive(point.i)}
              onTouchStart={() => setActive(point.i)}
              onClick={() => setActive(point.i)}
              onFocus={() => setActive(point.i)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setActive(point.i);
                }
              }}
            />
          ))}
        </svg>
        {showDot && (
          <div
            className="absolute -top-1 px-2 py-1 rounded-lg bg-foreground text-background dark:bg-popover dark:text-foreground dark:border dark:border-primary/40 text-[10px] font-semibold shadow-md pointer-events-none -translate-x-1/2"
            style={{ left: `${(shown.x / width) * 100}%` }}
          >
            {currencySymbol}{shown.value.toFixed(2)}
          </div>
        )}
      </div>

      {labels?.length > 0 && (
        <div className="flex justify-between mt-1 text-[10px] text-muted-foreground">
          {labels.map((item) => (
            <span key={item.key}>{item.label}</span>
          ))}
        </div>
      )}
    </div>
  );
};

export default SalesAreaChart;
