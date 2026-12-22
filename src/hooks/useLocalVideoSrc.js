import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';

/**
 * On native iOS WKWebView, AVFoundation cannot byte-range stream local MP4s
 * served over `capacitor://localhost` and frequently blocks `blob:capacitor://`
 * URLs in the out-of-process media player. Converting small bundled MP4 clips
 * to a `data:video/mp4;base64,...` URI lets muted inline video autoplay cleanly.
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
    setResolved(null);

    fetch(src)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((buf) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error || new Error('FileReader failed'));
        reader.readAsDataURL(new Blob([buf], { type: 'video/mp4' }));
      }))
      .then((dataUrl) => {
        if (!cancelled && typeof dataUrl === 'string') {
          setResolved(dataUrl);
        }
      })
      .catch(() => {
        if (!cancelled) setResolved(src);
      });

    return () => {
      cancelled = true;
    };
  }, [src, isIosNative]);

  return resolved;
};
