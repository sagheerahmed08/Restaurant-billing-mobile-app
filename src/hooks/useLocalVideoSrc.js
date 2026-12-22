import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';

/**
 * On native iOS WKWebView, AVFoundation cannot byte-range stream local MP4s
 * served over `capacitor://localhost` cleanly. Converting the bundled asset
 * to a `blob:` URL lets inline muted background videos autoplay immediately.
 */
export const useLocalVideoSrc = (src) => {
  const isIosNative = Capacitor.getPlatform() === 'ios';
  const [resolved, setResolved] = useState(() => (isIosNative ? null : src));

  useEffect(() => {
    if (!src || !isIosNative) {
      setResolved(src || null);
      return undefined;
    }

    let cancelled = false;
    let objectUrl = null;
    setResolved(null);

    fetch(src)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.blob();
      })
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setResolved(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setResolved(src);
      });

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [src, isIosNative]);

  return resolved;
};
