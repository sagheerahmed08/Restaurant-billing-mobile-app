import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';

const DIGIDINE_BLUE = '#01117A';
const DIGIDINE_BLUE_MID = '#1D32A8';

/**
 * DigiDine wordmark + 3-tier menu badge SVG rendered twice (muted base +
 * left-to-right clipped solid fill) so the brand logo itself fills 0 -> 100%.
 */
const DigiDineWordmark = ({ fillPercent }) => {
  const clamped = Math.max(0, Math.min(100, fillPercent));

  const renderMark = (filled) => (
    <div className="flex items-center justify-center gap-2 sm:gap-2.5 select-none">
      <span
        className="text-[44px] sm:text-[54px] font-extrabold tracking-[-0.045em] leading-none"
        style={{
          color: filled ? DIGIDINE_BLUE : 'rgba(1, 17, 122, 0.16)',
          backgroundImage: filled
            ? `linear-gradient(135deg, ${DIGIDINE_BLUE} 0%, ${DIGIDINE_BLUE_MID} 100%)`
            : undefined,
          WebkitBackgroundClip: filled ? 'text' : undefined,
          WebkitTextFillColor: filled ? 'transparent' : undefined,
        }}
      >
        digidin
      </span>

      {/* Three-plate badge standing in for the final 'e' silhouette */}
      <span
        className="w-8 sm:w-9 h-12 sm:h-14 rounded-lg p-[3px] flex flex-col justify-between shrink-0"
        style={{
          background: filled
            ? `linear-gradient(180deg, ${DIGIDINE_BLUE_MID} 0%, ${DIGIDINE_BLUE} 100%)`
            : 'rgba(1, 17, 122, 0.14)',
          boxShadow: filled ? '0 8px 20px -6px rgba(1, 17, 122, 0.45)' : 'none',
        }}
      >
        {[0, 1, 2].map((slot) => (
          <span
            key={slot}
            className="w-full h-[11px] sm:h-[13px] rounded-[3px] flex items-center justify-center gap-[2px]"
            style={{
              backgroundColor: filled ? '#F5F8FF' : 'rgba(255, 255, 255, 0.55)',
            }}
          >
            <span
              className="w-[1.5px] h-[6px] rounded-full"
              style={{ backgroundColor: filled ? DIGIDINE_BLUE : 'rgba(1, 17, 122, 0.25)' }}
            />
            <span
              className="w-[6px] h-[6px] rounded-full border-[1.5px]"
              style={{ borderColor: filled ? DIGIDINE_BLUE : 'rgba(1, 17, 122, 0.25)' }}
            />
            <span
              className="w-[1.5px] h-[6px] rounded-full"
              style={{ backgroundColor: filled ? DIGIDINE_BLUE : 'rgba(1, 17, 122, 0.25)' }}
            />
          </span>
        ))}
      </span>
    </div>
  );

  return (
    <div className="relative inline-block">
      <div aria-hidden="true">{renderMark(false)}</div>
      <div
        className="absolute inset-0 overflow-hidden"
        style={{
          clipPath: `inset(0 ${100 - clamped}% 0 0)`,
          WebkitClipPath: `inset(0 ${100 - clamped}% 0 0)`,
        }}
      >
        {renderMark(true)}
      </div>
    </div>
  );
};

/**
 * Matches the 3D DigiDine cold-start opening screen (`SplashIntro`), with a
 * smooth left-to-right DigiDine blue fill indicating 0% -> 100% session load.
 */
const AppLoadingScreen = ({ isLoading = true, progressHint = 0, onReady }) => {
  const [displayProgress, setDisplayProgress] = useState(() =>
    isLoading ? Math.max(4, Math.min(94, progressHint)) : 100,
  );
  const progressRef = useRef(displayProgress);
  const hintRef = useRef(progressHint);
  const onReadyRef = useRef(onReady);
  const completedRef = useRef(false);

  hintRef.current = progressHint;
  onReadyRef.current = onReady;

  useEffect(() => {
    progressRef.current = displayProgress;
  }, [displayProgress]);

  useEffect(() => {
    if (isLoading) {
      completedRef.current = false;
    }
  }, [isLoading]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const finish = () => {
      if (completedRef.current) return;
      completedRef.current = true;
      onReadyRef.current?.();
    };

    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (reduceMotion) {
      const next = isLoading ? Math.max(15, Math.min(94, hintRef.current)) : 100;
      setDisplayProgress(next);
      if (!isLoading) finish();
      return undefined;
    }

    let frameId;
    let doneTimer;
    let bgFallbackTimer;
    let lastTime = performance.now();

    if (!isLoading) {
      // Never get stuck if the tab was opened in the background where rAF is paused.
      bgFallbackTimer = setTimeout(() => {
        progressRef.current = 100;
        setDisplayProgress(100);
        finish();
      }, 900);
    }

    const tick = (now) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const cur = progressRef.current;
      let next = cur;

      if (isLoading) {
        const floorTarget = Math.min(94, Math.max(cur, hintRef.current));
        // Ease smoothly toward real auth stage progress, plus gentle trickle up to 94%
        const creepTarget = Math.max(floorTarget, Math.min(94, cur + dt * 28));
        next = cur + (creepTarget - cur) * Math.min(1, dt * 8);
        if (next > 94) next = 94;
      } else {
        // Sweep crisply to 100% when loading finishes
        const step = Math.max(dt * 260, (100 - cur) * Math.min(1, dt * 14));
        next = Math.min(100, cur + step);
      }

      progressRef.current = next;
      setDisplayProgress(next);

      if (!isLoading && next >= 99.6) {
        progressRef.current = 100;
        setDisplayProgress(100);
        doneTimer = setTimeout(finish, 140);
        return;
      }

      frameId = window.requestAnimationFrame(tick);
    };

    frameId = window.requestAnimationFrame(tick);
    return () => {
      if (frameId) window.cancelAnimationFrame(frameId);
      if (doneTimer) clearTimeout(doneTimer);
      if (bgFallbackTimer) clearTimeout(bgFallbackTimer);
    };
  }, [isLoading]);

  const rounded = Math.round(displayProgress);

  return (
    <motion.div
      initial={{ opacity: 0.98 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22, ease: 'easeOut' }}
      className="relative min-h-screen w-full overflow-hidden flex flex-col items-center justify-center px-6 select-none"
      style={{
        background: 'linear-gradient(180deg, #EAF0FD 0%, #D9E4FA 68%, #93A7E1 100%)',
      }}
      aria-busy={isLoading}
      aria-label={`Loading digidine, ${rounded}%`}
    >
      {/* Subtle out-of-focus studio circles echoing the 3D opening animation */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -top-10 left-[14%] w-40 h-40 rounded-full bg-[#93A7E1]/30 blur-2xl" />
        <div className="absolute top-[22%] right-[10%] w-48 h-48 rounded-full bg-white/55 blur-2xl" />
        <div className="absolute bottom-[18%] left-[8%] w-56 h-56 rounded-full bg-[#93A7E1]/25 blur-3xl" />
        <div className="absolute -bottom-12 right-[18%] w-44 h-44 rounded-full bg-[#6F86D6]/25 blur-2xl" />
      </div>

      <div className="relative z-10 flex flex-col items-center">
        <DigiDineWordmark fillPercent={displayProgress} />

        {/* Left-to-right 0 -> 100% DigiDine blue fill bar */}
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={rounded}
          aria-label="Loading progress"
          className="mt-7 w-52 sm:w-64 h-2 rounded-full bg-[#01117A]/12 overflow-hidden shadow-inner"
        >
          <div
            className="h-full rounded-full"
            style={{
              width: `${displayProgress}%`,
              background: `linear-gradient(90deg, ${DIGIDINE_BLUE} 0%, ${DIGIDINE_BLUE_MID} 100%)`,
            }}
          />
        </div>

        <p className="mt-2.5 text-xs font-semibold tracking-wider text-[#01117A]/75 tabular-nums">
          Loading {rounded}%
        </p>
      </div>

      <div
        className="relative z-10 mt-14 flex flex-col items-center gap-1 text-center"
        aria-hidden="true"
      >
        <span className="text-[11px] font-medium tracking-wide text-[#01117A]/55">
          a product of
        </span>
        <span className="text-sm font-extrabold tracking-[-0.03em] text-[#01117A]/85">
          digitize
        </span>
      </div>
    </motion.div>
  );
};

export default AppLoadingScreen;
