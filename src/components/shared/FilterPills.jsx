import React, { useEffect, useRef } from 'react';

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
    on: 'bg-primary text-primary-foreground border-primary shadow-sm',
    off: 'bg-card border-border text-primary hover:bg-accent/60',
  },
  green: {
    on: 'bg-emerald-600 text-white border-emerald-600 shadow-sm',
    off: 'bg-card border-border text-emerald-700 dark:text-emerald-400 hover:bg-accent/60',
  },
  amber: {
    on: 'bg-amber-500 text-white border-amber-500 shadow-sm',
    off: 'bg-card border-border text-amber-700 dark:text-amber-400 hover:bg-accent/60',
  },
  red: {
    on: 'bg-red-600 text-white border-red-600 shadow-sm',
    off: 'bg-card border-border text-red-700 dark:text-red-400 hover:bg-accent/60',
  },
  neutral: {
    on: 'bg-primary text-primary-foreground border-primary shadow-sm',
    off: 'bg-card border-border text-foreground/75 hover:text-foreground hover:bg-accent/60',
  },
};

const FilterPills = ({ options, value, onChange, ariaLabel, compact = false }) => {
  const rowRef = useRef(null);
  const activeRef = useRef(null);

  /*
    Bring the chosen pill fully into view.

    The row scrolls sideways, so a pill near the end stays half cut off by the
    container edge after it is picked -- you select "breverage" and are left
    looking at "breve". Selecting a filter and not being able to read which one
    is selected is the part that matters.

    Only this row's own scrollLeft is touched, never the page: scrollIntoView
    would also move the document vertically. Measured from bounding rects so it
    does not depend on which ancestor happens to be the offset parent.
  */
  useEffect(() => {
    const row = rowRef.current;
    const el = activeRef.current;
    if (!row || !el) return;

    const rowRect = row.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const gap = 12;                       // breathing room, not flush to the edge

    if (elRect.left < rowRect.left) {
      row.scrollBy({ left: elRect.left - rowRect.left - gap, behavior: 'smooth' });
    } else if (elRect.right > rowRect.right) {
      row.scrollBy({ left: elRect.right - rowRect.right + gap, behavior: 'smooth' });
    }
  }, [value, options.length]);

  return (
    <div className="scroll-row" role="tablist" aria-label={ariaLabel} ref={rowRef}>
      {options.map((option) => {
        const active = value === option.value;
        const tone = TONES[option.tone] || TONES.neutral;
        return (
          <button
            key={option.value}
            ref={active ? activeRef : undefined}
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
};

export default FilterPills;
