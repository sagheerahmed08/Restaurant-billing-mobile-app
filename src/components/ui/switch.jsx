import React from 'react';
import { motion } from 'motion/react';
import { cn } from '@/lib/utils';
import { tapLight } from '@/lib/haptics';

/**
 * Pure visual magnetic-glass toggle track + floating jewel thumb.
 * Shared by `<Switch>` and full-row setting switches so there is only one
 * toggle primitive across the app.
 */
const SwitchIndicator = ({ checked, className }) => (
  <span
    aria-hidden="true"
    className={cn(
      'relative inline-flex h-7 w-[52px] shrink-0 items-center rounded-full p-[3px] transition-all duration-200',
      checked
        ? 'bg-gradient-to-r from-primary to-primary/85 shadow-[inset_0_1px_1px_rgba(255,255,255,0.35),0_0_14px_-2px_hsl(var(--primary)/0.65)] justify-end'
        : 'bg-muted/90 dark:bg-white/10 border border-border/70 shadow-[inset_0_2px_5px_rgba(0,0,0,0.2)] justify-start',
      className
    )}
  >
    {/* Track status glyphs sitting behind the thumb */}
    <span className="pointer-events-none absolute inset-x-2 flex items-center justify-between">
      <span
        className={cn(
          'block h-2 w-[2px] rounded-full transition-opacity duration-200',
          checked ? 'bg-white/80 opacity-100' : 'opacity-0'
        )}
      />
      <span
        className={cn(
          'block h-1.5 w-1.5 rounded-full border border-foreground/30 transition-opacity duration-200',
          checked ? 'opacity-0' : 'opacity-100'
        )}
      />
    </span>

    <motion.span
      layout
      transition={{ type: 'spring', stiffness: 550, damping: 30, mass: 0.8 }}
      className="relative z-10 flex h-[22px] w-[22px] items-center justify-center rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.28),inset_0_-1px_1px_rgba(0,0,0,0.08)]"
    >
      <span
        className={cn(
          'h-1.5 w-1.5 rounded-full transition-colors duration-200',
          checked ? 'bg-primary' : 'bg-slate-300'
        )}
      />
    </motion.span>
  </span>
);

const Switch = React.forwardRef(({ checked, onCheckedChange, className, ...props }, ref) => (
  <motion.button
    type="button"
    role="switch"
    aria-checked={checked}
    ref={ref}
    whileTap={{ scale: 0.92 }}
    onClick={() => { tapLight(); onCheckedChange?.(!checked); }}
    className={cn(
      'inline-flex shrink-0 items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50',
      className
    )}
    {...props}
  >
    <SwitchIndicator checked={checked} />
  </motion.button>
));
Switch.displayName = 'Switch';

export { Switch, SwitchIndicator };
