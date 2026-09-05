import React, { useState } from 'react';

const CHART_WIDTH = 300;
const CHART_HEIGHT = 110;
const HOUR_LABELS = [0, 6, 12, 18, 23];

// Catmull-Rom -> cubic bezier, for a smooth line through every hourly point.
const smoothPath = (points) => {
  if (points.length < 2) return '';
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i === 0 ? i : i - 1];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
  }
  return d;
};

const RevenueChartCard = ({ currencySymbol, todaysRevenue, revenueChangePct, hourlyRevenue, onViewAll }) => {
  const [activeHour, setActiveHour] = useState(null);

  const maxValue = Math.max(...hourlyRevenue, 1) * 1.15;
  const points = hourlyRevenue.map((v, hour) => ({
    hour,
    value: v,
    x: (hour / (hourlyRevenue.length - 1)) * CHART_WIDTH,
    y: CHART_HEIGHT - (v / maxValue) * CHART_HEIGHT,
  }));

  const linePath = smoothPath(points);
  const areaPath = `${linePath} L ${CHART_WIDTH} ${CHART_HEIGHT} L 0 ${CHART_HEIGHT} Z`;
  const shown = activeHour !== null ? points[activeHour] : points.reduce((a, b) => (b.value > a.value ? b : a), points[0]);
  const hasPeak = shown && shown.value > 0;

  return (
    <div className="rounded-[22px] bg-card border border-border/70 shadow-sm p-4 mt-3">
      <div className="flex items-center justify-between mb-1">
        <h2 className="text-base font-bold text-foreground">Revenue Overview</h2>
        <button onClick={onViewAll} className="text-xs font-semibold text-primary">View All</button>
      </div>
      <div className="flex items-baseline gap-2 mb-3">
        <p className="text-xl font-bold text-foreground">{currencySymbol}{todaysRevenue.toFixed(2)}</p>
        <p className={`text-xs font-medium ${revenueChangePct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'}`}>
          {revenueChangePct >= 0 ? '▲' : '▼'} {Math.abs(revenueChangePct).toFixed(1)}% vs yesterday
        </p>
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          className="w-full h-28"
          preserveAspectRatio="none"
          onMouseLeave={() => setActiveHour(null)}
        >
          <defs>
            <linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity="0.28" />
              <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0, 0.33, 0.66, 1].map((f) => (
            <line key={f} x1="0" x2={CHART_WIDTH} y1={CHART_HEIGHT * f} y2={CHART_HEIGHT * f} stroke="hsl(var(--border))" strokeWidth="1" />
          ))}
          <path d={areaPath} fill="url(#revenueFill)" />
          <path d={linePath} fill="none" stroke="hsl(var(--primary))" strokeWidth="2.5" strokeLinecap="round" />
          {shown && hasPeak && (
            <circle cx={shown.x} cy={shown.y} r="4" fill="hsl(var(--primary))" stroke="white" strokeWidth="2" />
          )}
          {points.map((p) => (
            <rect
              key={p.hour}
              x={p.x - (CHART_WIDTH / points.length) / 2}
              y="0"
              width={CHART_WIDTH / points.length}
              height={CHART_HEIGHT}
              fill="transparent"
              onMouseEnter={() => setActiveHour(p.hour)}
            />
          ))}
        </svg>
        {shown && hasPeak && (
          <div
            className="absolute -top-1 px-2 py-1 rounded-lg bg-foreground text-background text-[10px] font-semibold shadow-md pointer-events-none -translate-x-1/2"
            style={{ left: `${(shown.x / CHART_WIDTH) * 100}%` }}
          >
            {currencySymbol}{shown.value.toFixed(2)}
          </div>
        )}
      </div>

      <div className="flex justify-between mt-1 text-[10px] text-muted-foreground">
        {HOUR_LABELS.map((h) => (
          <span key={h}>{h === 0 ? '12 AM' : h === 12 ? '12 PM' : h > 12 ? `${h - 12} PM` : `${h} AM`}</span>
        ))}
      </div>
    </div>
  );
};

export default RevenueChartCard;
