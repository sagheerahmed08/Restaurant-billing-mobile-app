import React, { forwardRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { cn } from '@/lib/utils';

/*
  Rows that visibly move when a list is sorted or filtered.

    <AnimatedList className="space-y-2">
      {rows.map((row) => <AnimatedListItem key={row.id}>…</AnimatedListItem>)}
    </AnimatedList>

  - Rows that stay glide from their old slot to their new one (`layout`).
  - Rows that leave are popped out of the flow at once ("popLayout") and fade
    quickly, so the others start moving immediately and a filtered-out row
    never lingers next to the empty state.
  - New rows fade and settle in.

  Keys must be stable ids (not the array index), or Motion can't tell which
  row went where. Reduced motion is handled app-wide by <MotionConfig>.
*/

const LAYOUT_SPRING = { type: 'spring', stiffness: 520, damping: 42, mass: 0.9 };

export const AnimatedList = ({ as: Tag = 'div', className, children, ...props }) => (
  // `relative` anchors rows that are popped out while they fade away.
  <Tag className={cn('relative', className)} {...props}>
    <AnimatePresence mode="popLayout" initial={false}>
      {children}
    </AnimatePresence>
  </Tag>
);

export const AnimatedListItem = forwardRef(({ className, children, ...props }, ref) => (
  <motion.div
    ref={ref}
    layout="position"
    initial={{ opacity: 0, scale: 0.97 }}
    animate={{ opacity: 1, scale: 1 }}
    exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.14 } }}
    transition={{ layout: LAYOUT_SPRING, opacity: { duration: 0.18 }, scale: { duration: 0.18 } }}
    className={className}
    {...props}
  >
    {children}
  </motion.div>
));
AnimatedListItem.displayName = 'AnimatedListItem';
