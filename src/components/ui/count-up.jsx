import React, { useEffect, useRef } from 'react';
import { animate, useReducedMotion } from 'motion/react';

/*
  A number that counts up (or down) to its new value instead of jumping.

  Counts from 0 the first time it shows (unless `fromZero` is false, which
  starts on the value), then from whatever it was showing whenever `value`
  changes. The text is written straight to the DOM on each
  frame, so the counting never re-renders React. Reduced-motion users get the
  final number immediately.

  `format` turns the in-between number into text, e.g. currency.
*/
const defaultFormat = (n) => String(Math.round(n));

const CountUp = ({ value, format = defaultFormat, duration = 0.9, fromZero = true, className }) => {
  const ref = useRef(null);
  const shownRef = useRef(fromZero ? 0 : Number(value) || 0);
  const formatRef = useRef(format);
  formatRef.current = format;
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    const target = Number(value) || 0;
    if (!el) return undefined;

    if (reduceMotion || shownRef.current === target) {
      shownRef.current = target;
      el.textContent = formatRef.current(target);
      return undefined;
    }

    const controls = animate(shownRef.current, target, {
      duration,
      ease: [0.16, 1, 0.3, 1], // fast start, gentle landing
      onUpdate: (latest) => {
        shownRef.current = latest;
        el.textContent = formatRef.current(latest);
      },
      onComplete: () => {
        shownRef.current = target;
        el.textContent = formatRef.current(target);
      },
    });
    return () => controls.stop();
  }, [value, duration, reduceMotion]);

  // The first paint shows the start value; the effect takes it from there.
  return (
    <span ref={ref} className={className}>
      {format(shownRef.current)}
    </span>
  );
};

export default CountUp;
