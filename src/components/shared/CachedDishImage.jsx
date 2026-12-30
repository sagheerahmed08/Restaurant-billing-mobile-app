import React, { memo, useCallback, useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { getCachedImageUrl, peekCachedImageUrl } from '@/lib/appCache';

/**
 * Shared dish photo component backed by in-memory object URLs + persistent
 * Cache Storage. Avoids flickering when navigating between Menu and POS screens
 * and keeps working when remote image hosts block CORS or go briefly offline.
 */
const CachedDishImage = memo(({
  src,
  name = '',
  className = '',
  fallbackMode = 'initial',
  fallbackClassName = '',
  iconClassName = 'w-4 h-4 text-muted-foreground',
}) => {
  const cleanSrc = typeof src === 'string' ? src.trim() : '';
  const initialPeek = cleanSrc ? peekCachedImageUrl(cleanSrc) : '';

  const [resolvedSrc, setResolvedSrc] = useState(() => initialPeek || cleanSrc);
  const [state, setState] = useState(() => (!cleanSrc ? 'none' : initialPeek ? 'loaded' : 'loading'));

  useEffect(() => {
    if (!cleanSrc) {
      setResolvedSrc('');
      setState('none');
      return undefined;
    }

    const memHit = peekCachedImageUrl(cleanSrc);
    if (memHit) {
      setResolvedSrc(memHit);
      setState('loaded');
      return undefined;
    }

    let cancelled = false;
    setResolvedSrc('');
    setState('loading');

    getCachedImageUrl(cleanSrc).then((nextSrc) => {
      if (cancelled) return;
      if (!nextSrc) {
        setResolvedSrc('');
        setState('error');
        return;
      }
      setResolvedSrc(nextSrc);
    });

    return () => {
      cancelled = true;
    };
  }, [cleanSrc]);

  const imgRef = useCallback((el) => {
    if (el && el.complete && resolvedSrc) {
      setState(el.naturalWidth > 0 ? 'loaded' : 'error');
    }
  }, [resolvedSrc]);

  const initial = (name || '?').trim().charAt(0).toUpperCase();

  return (
    <div className={`relative overflow-hidden bg-muted ${className}`} aria-hidden="true">
      {state !== 'none' && state !== 'error' && resolvedSrc && (
        <img
          ref={imgRef}
          src={resolvedSrc}
          alt=""
          loading="lazy"
          decoding="async"
          fetchpriority="low"
          referrerPolicy="no-referrer"
          draggable={false}
          onLoad={() => setState('loaded')}
          onError={() => {
            // If an object URL failed to decode, fall back to direct URL once before marking error.
            if (resolvedSrc !== cleanSrc && cleanSrc) {
              setResolvedSrc(cleanSrc);
              return;
            }
            setState('error');
          }}
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-200 ${
            state === 'loaded' ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
      {state === 'loading' && <div className="absolute inset-0 animate-pulse bg-muted-foreground/10" />}
      {(state === 'none' || state === 'error') && (
        fallbackMode === 'icon' ? (
          <div className={`absolute inset-0 flex items-center justify-center ${fallbackClassName}`}>
            <ImageOff className={iconClassName} />
          </div>
        ) : (
          <div className={`absolute inset-0 flex items-center justify-center bg-gradient-to-br from-primary/15 to-primary/5 ${fallbackClassName}`}>
            <span className="text-2xl font-bold text-primary/60 select-none">{initial}</span>
          </div>
        )
      )}
    </div>
  );
});

CachedDishImage.displayName = 'CachedDishImage';

export default CachedDishImage;
