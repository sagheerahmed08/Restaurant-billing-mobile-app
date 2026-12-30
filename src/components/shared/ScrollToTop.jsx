import { useEffect, useLayoutEffect } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Resets the viewport scroll offset back to the top-left origin so newly
 * opened routes never inherit the previous screen's scroll position.
 */
export const resetViewportScroll = () => {
  if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
    try {
      window.scrollTo(0, 0);
    } catch {
      // Ignore environments where window.scrollTo is stubbed or unimplemented.
    }
  }
  if (typeof document !== 'undefined') {
    if (document.documentElement) {
      document.documentElement.scrollTop = 0;
    }
    if (document.body) {
      document.body.scrollTop = 0;
    }
  }
};

/**
 * Disables automatic browser/WebView scroll restoration and scrolls every
 * route transition (and initial app entry) back to the top before paint.
 */
const ScrollToTop = () => {
  const { pathname, search } = useLocation();

  useEffect(() => {
    if (typeof window !== 'undefined' && window.history && 'scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
  }, []);

  useLayoutEffect(() => {
    resetViewportScroll();
    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      return undefined;
    }
    const rafId = window.requestAnimationFrame(resetViewportScroll);
    return () => window.cancelAnimationFrame(rafId);
  }, [pathname, search]);

  return null;
};

export default ScrollToTop;
