import React from 'react';

/**
 * The horizontal pill row used to scope a list. Options are
 * `{ value, label, count, tone }`; count and tone are optional.
 *
 * These are real buttons that drive real state — a filter that only decorates
 * is worse than no filter, because it silently lies about what is on screen.
 */

// Selected pills are filled so the choice is obvious at a glance; unselected
// ones only tint their text, keeping the row calm when nothing is chosen.
const TONES = {
  blue: {
    on: 'bg-primary text-primary-foreground border-primary',
    off: 'bg-card border-border text-primary',
  },
  green: {
    on: 'bg-emerald-600 text-white border-emerald-600',
    off: 'bg-card border-border text-emerald-700 dark:text-emerald-400',
  },
  amber: {
    on: 'bg-amber-500 text-white border-amber-500',
    off: 'bg-card border-border text-amber-700 dark:text-amber-400',
  },
  red: {
    on: 'bg-red-600 text-white border-red-600',
    off: 'bg-card border-border text-red-700 dark:text-red-400',
  },
  neutral: {
    on: 'bg-primary text-primary-foreground border-primary',
    off: 'bg-card border-border text-muted-foreground',
  },
};

const FilterPills = ({ options, value, onChange, ariaLabel, compact = false }) => (
  <div className="scroll-row" role="tablist" aria-label={ariaLabel}>
    {options.map((option) => {
      const active = value === option.value;
      const tone = TONES[option.tone] || TONES.neutral;
      return (
        <button
          key={option.value}
          role="tab"
          aria-selected={active}
          onClick={() => onChange(option.value)}
          className={`shrink-0 rounded-full border font-semibold transition-colors press tap-safe ${
            compact ? 'px-2.5 h-8 text-[11px]' : 'px-3.5 h-9 text-xs'
          } ${active ? tone.on : tone.off}`}
        >
          {option.label}
          {option.count !== undefined && (
            <span className={active ? 'opacity-80' : 'opacity-60'}> {option.count}</span>
          )}
        </button>
      );
    })}
  </div>
);

export default FilterPills;
