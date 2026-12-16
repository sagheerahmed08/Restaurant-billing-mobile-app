import React from 'react';

/**
 * One definition of every status the POS shows, so Tables, Take Away, Orders
 * and the invoice pages can't drift into different colours for the same thing.
 *
 * Each badge always carries its label, never colour alone — a red/green pair is
 * invisible to a colourblind cashier, and status is exactly the kind of thing
 * that must not be guessable only from hue.
 */
const TONES = {
  free: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  paid: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  ready: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  completed: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
  occupied: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  dine_in: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
  bill_requested: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30',
  pending: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30',
  preparing: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  takeaway: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  cancelled: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30',
  open: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  neutral: 'bg-muted text-muted-foreground border-border',
};

const StatusBadge = ({ status, label, className = '', dot = false }) => {
  const tone = TONES[status] || TONES.neutral;
  const urgent = status === 'bill_requested' || status === 'ready';
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-bold capitalize whitespace-nowrap ${tone} ${className}`}
    >
      {dot && <span className={`w-1.5 h-1.5 rounded-full bg-current opacity-75 ${urgent ? 'animate-pulse' : ''}`} />}
      {label || String(status).replace(/_/g, ' ')}
    </span>
  );
};

export default StatusBadge;
