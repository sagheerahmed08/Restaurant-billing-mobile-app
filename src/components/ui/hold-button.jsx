import React, { useCallback, useEffect, useRef, useState } from 'react';
import { tapLight, notifyWarning } from '@/lib/haptics';

/**
 * A destructive button that only fires after being held down for `holdMs`.
 * Holding fills the button from the left and slides out the label; letting
 * go early drains it and nothing happens. A quick tap just shows the label
 * ("Hold to delete") for a moment, so the gesture explains itself.
 *
 * Works with mouse, touch and keyboard (hold Space or Enter).
 */
const HoldButton = ({
  icon: Icon,
  label = 'Hold to delete',
  holdingLabel = 'Keep holding…',
  holdMs = 1500,
  onHoldComplete,
  disabled = false,
  className = '',
}) => {
  const [holding, setHolding] = useState(false);
  const [hint, setHint] = useState(false);
  const timer = useRef(null);
  const hintTimer = useRef(null);
  const startedAt = useRef(0);
  const fired = useRef(false);

  const clearTimers = () => {
    clearTimeout(timer.current);
    clearTimeout(hintTimer.current);
  };
  useEffect(() => clearTimers, []);

  const start = useCallback(() => {
    if (disabled || holding) return;
    fired.current = false;
    startedAt.current = Date.now();
    setHint(false);
    setHolding(true);
    tapLight();
    timer.current = setTimeout(() => {
      fired.current = true;
      setHolding(false);
      notifyWarning();
      onHoldComplete?.();
    }, holdMs);
  }, [disabled, holding, holdMs, onHoldComplete]);

  const cancel = useCallback(() => {
    if (!holding) return;
    clearTimeout(timer.current);
    setHolding(false);
    // A short tap: say what the button wants instead of doing nothing.
    if (!fired.current && Date.now() - startedAt.current < 400) {
      setHint(true);
      clearTimeout(hintTimer.current);
      hintTimer.current = setTimeout(() => setHint(false), 1800);
    }
  }, [holding]);

  const expanded = holding || hint;

  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onPointerDown={(e) => { if (e.button === 0) { e.currentTarget.setPointerCapture?.(e.pointerId); start(); } }}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
      onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); start(); } }}
      onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') cancel(); }}
      onBlur={cancel}
      onContextMenu={(e) => e.preventDefault()}
      className={`group relative isolate overflow-hidden inline-flex items-center justify-center h-10 min-w-10 px-3 rounded-xl border border-input bg-background text-destructive text-sm font-medium select-none touch-none [-webkit-touch-callout:none] transition-colors disabled:opacity-50 disabled:pointer-events-none [@media(hover:hover)]:hover:bg-destructive/10 ${className}`}
    >
      {/* The fill: runs to full over holdMs while held, drains fast on release. */}
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 -z-10 bg-destructive/20"
        style={{
          width: holding ? '100%' : '0%',
          transition: holding ? `width ${holdMs}ms linear` : 'width 200ms ease-out',
        }}
      />
      {Icon && <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />}
      <span
        aria-hidden="true"
        className={`overflow-hidden whitespace-nowrap transition-[max-width,opacity,margin] duration-200 ease-out ${
          expanded ? 'max-w-[10rem] opacity-100 ml-1.5' : 'max-w-0 opacity-0 ml-0 group-focus-visible:max-w-[10rem] group-focus-visible:opacity-100 group-focus-visible:ml-1.5'
        }`}
      >
        {holding ? holdingLabel : label}
      </span>
    </button>
  );
};

export default HoldButton;
