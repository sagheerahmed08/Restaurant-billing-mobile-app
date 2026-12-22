import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';

/**
 * Unified DigiDine opening & session-loading screen. Renders pre-baked 3D
 * WebP sprites of `digidine_3d.glb` and `digitize_3d.glb` so boot needs zero
 * Three.js bundle weight or WebGL shader compilation while sweeping the
 * DigiDine logo fill smoothly left-to-right from 0% to 100%.
 */
const AppLoadingScreen = ({ isLoading = true, progressHint = 0, onReady }) => {
  const [displayProgress, setDisplayProgress] = useState(() =>
    isLoading ? Math.max(8, Math.min(95, progressHint)) : 100,
  );
  const [reduceMotion] = useState(
    () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches),
  );

  const progressRef = useRef(displayProgress);
  const hintRef = useRef(progressHint);
  const onReadyRef = useRef(onReady);
  const completedRef = useRef(false);
  const mountedAtRef = useRef(typeof performance !== 'undefined' ? performance.now() : Date.now());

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

    if (reduceMotion) {
      const next = isLoading ? Math.max(20, Math.min(95, hintRef.current)) : 100;
      setDisplayProgress(next);
      if (!isLoading) finish();
      return undefined;
    }

    let frameId;
    let doneTimer;
    let bgFallbackTimer;
    let lastTime = performance.now();

    const minSweepMs = 550;
    if (!isLoading) {
      const elapsed = performance.now() - mountedAtRef.current;
      const fallbackMs = Math.max(220, Math.round(minSweepMs - elapsed + 160));
      bgFallbackTimer = setTimeout(() => {
        progressRef.current = 100;
        setDisplayProgress(100);
        finish();
      }, fallbackMs);
    }

    const tick = (now) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const elapsed = now - mountedAtRef.current;

      const cur = progressRef.current;
      let next = cur;

      if (isLoading || elapsed < minSweepMs) {
        const sweepCap = isLoading ? 95 : 96;
        const floorTarget = Math.min(sweepCap, Math.max(cur, hintRef.current, (elapsed / minSweepMs) * 90));
        const creepTarget = Math.max(floorTarget, Math.min(sweepCap, cur + dt * 110));
        next = cur + (creepTarget - cur) * Math.min(1, dt * 14);
        if (next > sweepCap) next = sweepCap;
      } else {
        const step = Math.max(dt * 420, (100 - cur) * Math.min(1, dt * 18));
        next = Math.min(100, cur + step);
      }

      progressRef.current = next;
      setDisplayProgress(next);

      if (!isLoading && elapsed >= minSweepMs && next >= 99.6) {
        progressRef.current = 100;
        setDisplayProgress(100);
        doneTimer = setTimeout(finish, 60);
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
  }, [isLoading, reduceMotion]);

  const rounded = Math.round(displayProgress);
  const clamped = Math.max(0, Math.min(100, displayProgress));
  const [isDark] = useState(() => {
    if (typeof document !== 'undefined' && document.documentElement?.classList?.contains('dark')) {
      return true;
    }
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem('digibill.darkMode') === 'true';
    } catch {
      return false;
    }
  });
  const baseUrl = import.meta.env.BASE_URL || './';
  const unfilledSrc = `${baseUrl}digidine-3d-unfilled.webp`;
  const filledSrc = `${baseUrl}digidine-3d-filled.webp`;
  const digitizeSrc = `${baseUrl}digitize-3d.webp`;

  return (
    <motion.div
      initial={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.14, ease: 'easeOut' }}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={rounded}
      aria-busy={isLoading}
      aria-label={`Loading digidine, ${rounded}%`}
      className="fixed inset-0 z-50 w-full h-full overflow-hidden flex flex-col items-center px-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.25rem,calc(env(safe-area-inset-bottom)+0.75rem))] select-none"
      style={{
        background: isDark
          ? 'linear-gradient(180deg, #090D16 0%, #0E1628 65%, #172542 100%)'
          : 'linear-gradient(180deg, #EAF0FD 0%, #D9E4FA 68%, #93A7E1 100%)',
      }}
    >
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {isDark ? (
          <>
            <div className="absolute -top-10 left-[14%] w-44 h-44 rounded-full bg-[#3B82F6]/15 blur-3xl" />
            <div className="absolute top-[28%] right-[8%] w-52 h-52 rounded-full bg-[#6366F1]/12 blur-3xl" />
            <div className="absolute -bottom-12 right-[18%] w-48 h-48 rounded-full bg-[#1D4ED8]/20 blur-3xl" />
          </>
        ) : (
          <>
            <div className="absolute -top-10 left-[14%] w-40 h-40 rounded-full bg-[#93A7E1]/30 blur-2xl" />
            <div className="absolute top-[22%] right-[10%] w-48 h-48 rounded-full bg-white/55 blur-2xl" />
            <div className="absolute bottom-[18%] left-[8%] w-56 h-56 rounded-full bg-[#93A7E1]/25 blur-3xl" />
            <div className="absolute -bottom-12 right-[18%] w-44 h-44 rounded-full bg-[#6F86D6]/25 blur-2xl" />
          </>
        )}
      </div>

      {/* Centered 3D DigiDine logo filling left-to-right */}
      <div className="relative z-10 flex-1 w-full flex items-center justify-center">
        <div className="relative w-72 sm:w-80 aspect-[960/360]">
          <img
            src={unfilledSrc}
            alt=""
            aria-hidden="true"
            decoding="async"
            className={`block w-full h-full object-contain ${isDark ? 'opacity-35 brightness-150' : ''}`}
          />
          <div
            className="absolute inset-0 overflow-hidden"
            style={{
              clipPath: `inset(0 ${100 - clamped}% 0 0)`,
              WebkitClipPath: `inset(0 ${100 - clamped}% 0 0)`,
              willChange: 'clip-path',
            }}
          >
            <img
              src={filledSrc}
              alt="digidine"
              decoding="async"
              className="block w-full h-full object-contain"
            />
          </div>
        </div>
      </div>

      {/* Very bottom centered "a product of" + 3D digitize attribution */}
      <div
        className="relative z-10 mt-auto flex flex-col items-center gap-0.5 text-center"
        aria-hidden="true"
      >
        <span className={`text-[11px] font-medium tracking-wide leading-none ${isDark ? 'text-slate-300/75' : 'text-[#01117A]/60'}`}>
          a product of
        </span>
        <img
          src={digitizeSrc}
          alt=""
          decoding="async"
          className={`w-28 sm:w-32 aspect-[480/160] object-contain ${isDark ? 'brightness-110' : ''}`}
        />
      </div>
    </motion.div>
  );
};

export default AppLoadingScreen;
