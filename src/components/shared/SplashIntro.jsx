import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '@/contexts/AuthContext';

const SPLASH_SESSION_KEY = 'digibill.splashPlayed';

const getInitialVariant = () => {
  if (typeof window === 'undefined') return { orientation: 'portrait', squareish: false };
  const w = window.innerWidth;
  const h = window.innerHeight || 1;
  const ratio = w / h;
  return {
    orientation: ratio >= 1 ? 'landscape' : 'portrait',
    squareish: ratio > 0.62 && ratio < 1,
  };
};

const hasReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

const alreadyPlayedInSession = () => {
  try {
    if (typeof window !== 'undefined' && window.location.pathname.endsWith('/auth/callback')) {
      return true;
    }
    return sessionStorage.getItem(SPLASH_SESSION_KEY) === '1';
  } catch {
    return false;
  }
};

const markSplashPlayed = () => {
  try {
    sessionStorage.setItem(SPLASH_SESSION_KEY, '1');
  } catch {
    // Ignore storage errors in restricted WebViews/private mode
  }
};

/**
 * Cold-start 3D DigiDine opening animation.
 * Plays once per session with responsive portrait (mobile) and landscape
 * (tablet/web) MP4 renders, preloads auth underneath, and skips cleanly on tap.
 */
const SplashIntro = () => {
  const { loading: authLoading } = useAuth();
  const [animPending, setAnimPending] = useState(
    () => !hasReducedMotion() && !alreadyPlayedInSession(),
  );
  const [videoDone, setVideoDone] = useState(false);
  const [layout, setLayout] = useState(getInitialVariant);
  const [videoReady, setVideoReady] = useState(false);
  const videoRef = useRef(null);

  // Stay visible until the opening logo animation finishes AND initial auth check settles
  // (capped by the safety timer), so a remembered user goes Logo Screen -> Dashboard cleanly
  // with no flash of a second loading screen or Login page.
  const visible = animPending && (!videoDone || authLoading);

  useEffect(() => {
    if (!animPending) return undefined;

    const updateLayout = () => setLayout(getInitialVariant());
    window.addEventListener('resize', updateLayout);

    // Fallback safety timer in case a browser blocks autoplay or network stalls.
    const safetyTimer = setTimeout(() => {
      markSplashPlayed();
      setVideoDone(true);
      setAnimPending(false);
    }, 5000);

    return () => {
      window.removeEventListener('resize', updateLayout);
      clearTimeout(safetyTimer);
    };
  }, [animPending]);

  useEffect(() => {
    if (!visible) return;
    const vid = videoRef.current;
    if (vid && vid.paused) {
      vid.play().catch(() => {});
    }
  }, [layout.orientation, visible]);

  const finish = (force = false) => {
    markSplashPlayed();
    setVideoDone(true);
    if (force || !authLoading) {
      setAnimPending(false);
    }
  };

  useEffect(() => {
    if (animPending && videoDone && !authLoading) {
      setAnimPending(false);
    }
  }, [animPending, videoDone, authLoading]);

  const baseUrl = import.meta.env.BASE_URL || './';
  const posterSrc = `${baseUrl}splash-${layout.orientation}-poster.jpg`;
  const videoSrc = `${baseUrl}splash-${layout.orientation}.mp4`;
  const fitClass = layout.squareish ? 'object-contain' : 'object-cover';

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="digidine-splash"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
          onClick={() => finish(true)}
          role="dialog"
          aria-modal="true"
          aria-label="DigiDine opening animation"
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-hidden select-none cursor-pointer"
          style={{
            background:
              'linear-gradient(180deg, #EAF0FD 0%, #D9E4FA 68%, #93A7E1 100%)',
          }}
        >
          <img
            src={posterSrc}
            alt=""
            aria-hidden="true"
            className={`absolute inset-0 w-full h-full ${fitClass}`}
          />

          <video
            ref={videoRef}
            key={layout.orientation}
            src={videoSrc}
            poster={posterSrc}
            autoPlay
            muted
            playsInline
            preload="auto"
            onCanPlay={() => setVideoReady(true)}
            onEnded={() => finish(false)}
            onError={() => finish(true)}
            className={`relative z-10 w-full h-full ${fitClass} transition-opacity duration-200 ${
              videoReady ? 'opacity-100' : 'opacity-0'
            }`}
          />

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              finish(true);
            }}
            aria-label="Skip opening animation"
            className="absolute z-20 right-4 top-[calc(env(safe-area-inset-top)+1rem)] min-h-[44px] px-4 rounded-full bg-[#01117A]/10 hover:bg-[#01117A]/20 active:bg-[#01117A]/25 text-[#01117A] text-xs font-semibold backdrop-blur-sm border border-[#01117A]/15 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01117A]"
          >
            Skip
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default SplashIntro;
