import React, { forwardRef } from 'react';

/**
 * An icon button whose label slides out only when someone is reaching for it:
 * on mouse hover (real hover devices only, so it doesn't stick open after a
 * tap), on keyboard focus, and while it is being pressed. At rest it is a
 * square icon, which keeps a crowded header readable.
 *
 * The label is always in the accessible name, expanded or not.
 */
const TONES = {
  outline: 'border border-input bg-background text-foreground hover:bg-accent',
  primary: 'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90',
};

const ExpandingButton = forwardRef(({
  icon: Icon,
  label,
  tone = 'outline',
  expanded = false,
  className = '',
  ...props
}, ref) => (
  <button
    ref={ref}
    type="button"
    aria-label={label}
    className={`group inline-flex items-center justify-center h-10 min-w-10 px-3 rounded-xl text-sm font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none ${TONES[tone] || TONES.outline} ${className}`}
    {...props}
  >
    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
    <span
      aria-hidden="true"
      className={`overflow-hidden whitespace-nowrap transition-[max-width,opacity,margin] duration-200 ease-out ${
        expanded
          ? 'max-w-[10rem] opacity-100 ml-1.5'
          : 'max-w-0 opacity-0 ml-0 [@media(hover:hover)]:group-hover:max-w-[10rem] [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-hover:ml-1.5 group-focus-visible:max-w-[10rem] group-focus-visible:opacity-100 group-focus-visible:ml-1.5 group-active:max-w-[10rem] group-active:opacity-100 group-active:ml-1.5'
      }`}
    >
      {label}
    </span>
  </button>
));
ExpandingButton.displayName = 'ExpandingButton';

export default ExpandingButton;
