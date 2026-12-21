import React from 'react';
import { motion } from 'motion/react';
import { cn } from '@/lib/utils';

/*
  The selected-tab highlight that slides between options.

  Render it inside the selected option only, with the same `layoutId` for
  every option in one group: Motion then animates it from the old tab to the
  new one. Get a per-group id from React's useId() so two groups on one
  screen never steal each other's highlight.

  The option itself needs `relative isolate` and no background of its own
  while selected: the highlight sits at -z-10 inside that stacking context,
  so it is drawn above the option's background but behind its label.
*/
const SPRING = { type: 'spring', stiffness: 520, damping: 38, mass: 0.8 };

const TabHighlight = ({ layoutId, className }) => (
  <motion.span
    layoutId={layoutId}
    aria-hidden="true"
    transition={SPRING}
    className={cn('absolute inset-0 -z-10 pointer-events-none', className)}
  />
);

export default TabHighlight;
