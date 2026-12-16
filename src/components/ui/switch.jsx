import React from 'react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';

const Switch = React.forwardRef(({ checked, onCheckedChange, className, ...props }, ref) => (
  <motion.button
    type="button"
    role="switch"
    aria-checked={checked}
    ref={ref}
    whileTap={{ scale: 0.94 }}
    onClick={() => onCheckedChange?.(!checked)}
    className={cn(
      'inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50',
      checked ? 'bg-primary justify-end' : 'bg-input justify-start',
      className
    )}
    {...props}
  >
    <motion.span
      layout
      transition={{ type: 'spring', stiffness: 520, damping: 32 }}
      className="pointer-events-none block h-5 w-5 rounded-full bg-background shadow-md ring-0"
    />
  </motion.button>
));
Switch.displayName = 'Switch';

export { Switch };
