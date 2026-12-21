import React, { useEffect, useId, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import TabHighlight from '@/components/ui/tab-highlight';

/**
 * The horizontal pill row used to scope a list. Options are
 * `{ value, label, count, tone }`; count and tone are optional.
 *
 * These are real buttons that drive real state — a filter that only decorates
 * is worse than no filter, because it silently lies about what is on screen.
 */

// Selected pills are filled so the choice is obvious at a glance; unselected
// ones only tint their text, keeping the row calm when nothing is chosen.
// The fill (`fill`) is a separate element that slides between pills, so the
// selected pill itself (`on`) only sets text and drops its border colour.
const TONES = {
  blue: {
    on: 'text-primary-foreground border-transparent',
    fill: 'bg-primary shadow-sm',
    off: 'bg-card border-border text-primary hover:bg-accent/60',
  },
  green: {
    on: 'text-white border-transparent',
    fill: 'bg-emerald-600 shadow-sm',
    off: 'bg-card border-border text-emerald-700 dark:text-emerald-400 hover:bg-accent/60',
  },
  amber: {
    on: 'text-white border-transparent',
    fill: 'bg-amber-500 shadow-sm',
    off: 'bg-card border-border text-amber-700 dark:text-amber-400 hover:bg-accent/60',
  },
  red: {
    on: 'text-white border-transparent',
    fill: 'bg-red-600 shadow-sm',
    off: 'bg-card border-border text-red-700 dark:text-red-400 hover:bg-accent/60',
  },
  neutral: {
    on: 'text-primary-foreground border-transparent',
    fill: 'bg-primary shadow-sm',
    off: 'bg-card border-border text-foreground/75 hover:text-foreground hover:bg-accent/60',
  },
};

const FilterPills = ({ options, value, onChange, ariaLabel, compact = false }) => {
  const rowRef = useRef(null);
  const activeRef = useRef(null);
  const highlightId = `filter-pill-${useId()}`;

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

  /*
    Which edges have hidden pills. Drives the arrow buttons, so a row that
    runs off the screen says so -- and can be scrolled with a mouse, which
    has no sideways swipe.
  */
  const [edges, setEdges] = useState({ left: false, right: false });
  useEffect(() => {
    const row = rowRef.current;
    if (!row) return undefined;
    const update = () => {
      const max = row.scrollWidth - row.clientWidth;
      setEdges({ left: row.scrollLeft > 4, right: row.scrollLeft < max - 4 });
    };
    update();
    row.addEventListener('scroll', update, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    ro?.observe(row);
    return () => {
      row.removeEventListener('scroll', update);
      ro?.disconnect();
    };
  }, [options.length]);

  const page = (direction) => {
    const row = rowRef.current;
    if (row) row.scrollBy({ left: direction * row.clientWidth * 0.7, behavior: 'smooth' });
  };

  const arrow = (side) => {
    const Icon = side === 'left' ? ChevronLeft : ChevronRight;
    return (
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        onClick={() => page(side === 'left' ? -1 : 1)}
        className={`absolute top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-full border border-border bg-card/95 backdrop-blur shadow-md flex items-center justify-center text-foreground/80 hover:text-foreground transition-opacity ${
          side === 'left' ? '-left-1' : '-right-1'
        } ${edges[side] ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
      >
        <Icon className="w-4 h-4" />
      </button>
    );
  };

  return (
    <div className="relative">
    {arrow('left')}
    {arrow('right')}
    <div className="scroll-row scroll-fade-x" role="tablist" aria-label={ariaLabel} ref={rowRef}>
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
            className={`relative isolate shrink-0 rounded-full border font-semibold transition-colors press tap-safe ${
              compact ? 'px-2.5 h-8 text-[11px]' : 'px-3.5 h-9 text-xs'
            } ${active ? tone.on : tone.off}`}
          >
            {active && <TabHighlight layoutId={highlightId} className={`-inset-px rounded-full ${tone.fill}`} />}
            {option.label}
            {option.count !== undefined && (
              <span className={active ? 'opacity-80' : 'opacity-60'}> {option.count}</span>
            )}
          </button>
        );
      })}
    </div>
    </div>
  );
};

export default FilterPills;
