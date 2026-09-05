import React from 'react';

/**
 * The horizontal pill row used to scope a list. Options are
 * `{ value, label, count }`; count is optional and rendered in parentheses.
 *
 * These are real buttons that drive real state — a filter that only decorates
 * is worse than no filter, because it silently lies about what is on screen.
 */
const FilterPills = ({ options, value, onChange, ariaLabel }) => (
  <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar" role="tablist" aria-label={ariaLabel}>
    {options.map((option) => {
      const active = value === option.value;
      return (
        <button
          key={option.value}
          role="tab"
          aria-selected={active}
          onClick={() => onChange(option.value)}
          className={`shrink-0 px-3.5 h-9 rounded-full text-xs font-semibold transition-colors ${
            active ? 'bg-primary text-primary-foreground' : 'bg-card border border-border text-muted-foreground'
          }`}
        >
          {option.label}{option.count !== undefined ? ` (${option.count})` : ''}
        </button>
      );
    })}
  </div>
);

export default FilterPills;
