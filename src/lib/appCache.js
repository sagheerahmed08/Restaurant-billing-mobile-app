const MENU_CACHE_KEY = 'digibill.menu_snapshot.v1';
const DASHBOARD_CACHE_KEY = 'digibill.dashboard_snapshot.v1';
const IMAGE_META_KEY = 'digibill.image_cache_meta.v1';
const MEDIA_META_KEY = 'digibill.media_cache_meta.v1';
const SETTINGS_CACHE_KEY = 'digibill_shop_settings';

export const IMAGE_CACHE_NAME = 'digidine-images-v1';
export const MEDIA_CACHE_NAME = 'digidine-media-v1';

const MAX_OBJECT_URLS = 250;
const objectUrlMap = new Map();
const inFlightImageLoads = new Map();
let inFlightMediaPrewarm = null;
const statsListeners = new Set();

const safeGetStorage = () => {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
};

const safeGetCaches = () => {
  try {
    return typeof window !== 'undefined' && window.caches ? window.caches : null;
  } catch {
    return null;
  }
};

const readJsonStorage = (key, fallback = null) => {
  const storage = safeGetStorage();
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
};

const writeJsonStorage = (key, value) => {
  const storage = safeGetStorage();
  if (!storage) return false;
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
};

const removeStorageKey = (key) => {
  const storage = safeGetStorage();
  if (!storage) return;
  try {
    storage.removeItem(key);
  } catch {
    // Ignore storage access errors.
  }
};

const utf8ByteLength = (str) => {
  if (!str) return 0;
  try {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str).length;
    }
  } catch {
    // Fallback below
  }
  return str.length;
};

export const notifyCacheStatsChanged = () => {
  statsListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Ignore subscriber errors.
    }
  });
};

export const subscribeCacheStats = (listener) => {
  statsListeners.add(listener);
  return () => {
    statsListeners.delete(listener);
  };
};

export const formatBytes = (bytes) => {
  const n = Number(bytes) || 0;
  if (n <= 0) return '0 B';
  if (n < 1024) return `${n} B`;
  const kb = n / 1024;
  if (kb < 1024) return `${kb >= 100 ? Math.round(kb) : kb.toFixed(1).replace(/\.0$/, '')} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
};

const normalizeUrl = (url) => {
  if (typeof url !== 'string') return '';
  return url.trim();
};

const isCacheableHttpUrl = (url) => /^https?:\/\//i.test(url);

const isSameOriginOrRelativeUrl = (url) => Boolean(url) && !/^data:|^blob:/i.test(url);

// --- Menu Snapshot ---

export const readMenuSnapshot = () => {
  const parsed = readJsonStorage(MENU_CACHE_KEY, null);
  if (!parsed || !Array.isArray(parsed.menuItems) || !Array.isArray(parsed.categories)) {
    return null;
  }
  return {
    menuItems: parsed.menuItems,
    categories: parsed.categories,
    savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
  };
};

export const saveMenuSnapshot = (snapshot) => {
  if (!snapshot || !Array.isArray(snapshot.menuItems) || !Array.isArray(snapshot.categories)) {
    return false;
  }
  const payload = {
    menuItems: snapshot.menuItems,
    categories: snapshot.categories,
    savedAt: typeof snapshot.savedAt === 'number' ? snapshot.savedAt : Date.now(),
  };
  const ok = writeJsonStorage(MENU_CACHE_KEY, payload);
  if (ok) notifyCacheStatsChanged();
  return ok;
};

export const clearMenuSnapshot = () => {
  removeStorageKey(MENU_CACHE_KEY);
  notifyCacheStatsChanged();
};

// --- Dashboard Stats Snapshot (scoped to local calendar day) ---

const localDayStamp = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const readDashboardSnapshot = () => {
  const parsed = readJsonStorage(DASHBOARD_CACHE_KEY, null);
  if (!parsed || parsed.day !== localDayStamp() || !Array.isArray(parsed.todaysOrders)) {
    return null;
  }
  return {
    todaysOrders: parsed.todaysOrders,
    yesterdayRevenue: Number(parsed.yesterdayRevenue) || 0,
    openOrdersCount: Number(parsed.openOrdersCount) || 0,
    openDineInCount: Number(parsed.openDineInCount) || 0,
    openTakeawayCount: Number(parsed.openTakeawayCount) || 0,
    savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
  };
};

export const saveDashboardSnapshot = (snapshot) => {
  if (!snapshot || !Array.isArray(snapshot.todaysOrders)) return false;
  return writeJsonStorage(DASHBOARD_CACHE_KEY, {
    ...snapshot,
    day: localDayStamp(),
    savedAt: typeof snapshot.savedAt === 'number' ? snapshot.savedAt : Date.now(),
  });
};

export const clearDashboardSnapshot = () => {
  removeStorageKey(DASHBOARD_CACHE_KEY);
};

// --- Image Cache (Cache Storage + bounded Object URL memory cache) ---

const readImageMeta = () => {
  const meta = readJsonStorage(IMAGE_META_KEY, null);
  return meta && typeof meta === 'object' ? meta : {};
};

const writeImageMeta = (meta) => {
  writeJsonStorage(IMAGE_META_KEY, meta);
};

const rememberObjectUrl = (url, objectUrl) => {
  if (objectUrlMap.has(url)) {
    const existing = objectUrlMap.get(url);
    objectUrlMap.delete(url);
    objectUrlMap.set(url, objectUrl || existing);
    return;
  }
  if (objectUrlMap.size >= MAX_OBJECT_URLS) {
    const oldestKey = objectUrlMap.keys().next().value;
    const oldestUrl = objectUrlMap.get(oldestKey);
    objectUrlMap.delete(oldestKey);
    try {
      if (oldestUrl && oldestUrl.startsWith('blob:') && typeof URL !== 'undefined' && URL.revokeObjectURL) {
        URL.revokeObjectURL(oldestUrl);
      }
    } catch {
      // Ignore revoke errors.
    }
  }
  objectUrlMap.set(url, objectUrl);
};

export const peekCachedImageUrl = (rawUrl) => {
  const url = normalizeUrl(rawUrl);
  if (!url) return '';
  if (objectUrlMap.has(url)) {
    const hit = objectUrlMap.get(url);
    // Refresh recency
    objectUrlMap.delete(url);
    objectUrlMap.set(url, hit);
    return hit;
  }
  return '';
};

const responseToImageObjectUrl = async (response) => {
  if (!response || !response.ok || response.type === 'opaque') return '';
  const blob = await response.blob();
  if (!blob || blob.size <= 0) return '';
  if (blob.type && !blob.type.startsWith('image/')) return '';
  if (typeof URL === 'undefined' || !URL.createObjectURL) return '';
  return { objectUrl: URL.createObjectURL(blob), bytes: blob.size };
};

export const getCachedImageUrl = async (rawUrl) => {
  const url = normalizeUrl(rawUrl);
  if (!url) return '';

  const memHit = peekCachedImageUrl(url);
  if (memHit) return memHit;

  if (!isSameOriginOrRelativeUrl(url)) return url;

  if (inFlightImageLoads.has(url)) {
    return inFlightImageLoads.get(url);
  }

  const task = (async () => {
    const cacheStorage = safeGetCaches();
    const meta = readImageMeta();

    try {
      if (cacheStorage) {
        const cache = await cacheStorage.open(IMAGE_CACHE_NAME);
        const cached = await cache.match(url);
        if (cached) {
          if (cached.type === 'opaque') {
            return url;
          }
          const converted = await responseToImageObjectUrl(cached);
          if (converted) {
            rememberObjectUrl(url, converted.objectUrl);
            if (!meta[url] || meta[url].bytes !== converted.bytes) {
              meta[url] = { bytes: converted.bytes, opaque: false, cachedAt: Date.now() };
              writeImageMeta(meta);
              notifyCacheStatsChanged();
            }
            return converted.objectUrl;
          }
        }
      }

      if (typeof fetch !== 'function') return url;

      // Try CORS first so we can persist exact bytes and serve offline blob URLs.
      try {
        const res = await fetch(url, { mode: 'cors', referrerPolicy: 'no-referrer' });
        if (res && res.ok) {
          const cloneForCache = res.clone();
          const converted = await responseToImageObjectUrl(res);
          if (converted) {
            if (cacheStorage) {
              const cache = await cacheStorage.open(IMAGE_CACHE_NAME);
              await cache.put(url, cloneForCache);
            }
            rememberObjectUrl(url, converted.objectUrl);
            meta[url] = { bytes: converted.bytes, opaque: false, cachedAt: Date.now() };
            writeImageMeta(meta);
            notifyCacheStatsChanged();
            return converted.objectUrl;
          }
        }
      } catch {
        // Fall through to no-cors fallback below.
      }

      // Host does not send CORS headers: warm CacheStorage/HTTP cache via no-cors
      // and let <img> load the original URL with no-referrer.
      if (cacheStorage && isCacheableHttpUrl(url)) {
        try {
          const opaqueRes = await fetch(url, { mode: 'no-cors', referrerPolicy: 'no-referrer' });
          if (opaqueRes && opaqueRes.type === 'opaque') {
            const cache = await cacheStorage.open(IMAGE_CACHE_NAME);
            await cache.put(url, opaqueRes);
            meta[url] = { bytes: 0, opaque: true, cachedAt: Date.now() };
            writeImageMeta(meta);
            notifyCacheStatsChanged();
          }
        } catch {
          // Offline or blocked host; let <img> attempt direct load or fallback.
        }
      }

      return url;
    } catch {
      return url;
    } finally {
      inFlightImageLoads.delete(url);
    }
  })();

  inFlightImageLoads.set(url, task);
  return task;
};

export const prewarmDishImages = async (menuItems = [], { concurrency = 4 } = {}) => {
  if (!Array.isArray(menuItems) || menuItems.length === 0) return 0;

  const meta = readImageMeta();
  const urls = Array.from(
    new Set(
      menuItems
        .map((item) => normalizeUrl(item?.image_url))
        .filter((url) => url && !objectUrlMap.has(url) && !meta[url]),
    ),
  );

  if (urls.length === 0) return 0;

  let index = 0;
  let warmed = 0;
  const workerCount = Math.max(1, Math.min(concurrency, urls.length));

  const workers = Array.from({ length: workerCount }, async () => {
    while (index < urls.length) {
      const nextUrl = urls[index];
      index += 1;
      try {
        await getCachedImageUrl(nextUrl);
        warmed += 1;
      } catch {
        // Skip broken image URLs silently.
      }
    }
  });

  await Promise.all(workers);
  return warmed;
};

export const releaseImageObjectUrls = () => {
  for (const value of objectUrlMap.values()) {
    try {
      if (value && value.startsWith('blob:') && typeof URL !== 'undefined' && URL.revokeObjectURL) {
        URL.revokeObjectURL(value);
      }
    } catch {
      // Ignore revoke errors.
    }
  }
  objectUrlMap.clear();
};

export const clearImageCache = async () => {
  releaseImageObjectUrls();
  removeStorageKey(IMAGE_META_KEY);
  const cacheStorage = safeGetCaches();
  if (cacheStorage) {
    try {
      await cacheStorage.delete(IMAGE_CACHE_NAME);
    } catch {
      // Ignore CacheStorage delete errors.
    }
  }
  notifyCacheStatsChanged();
};

// --- Bundled Media & 3D Asset Prewarm ---

const BUNDLED_MEDIA_FILES = [
  'digidine-3d-filled.webp',
  'digidine-3d-unfilled.webp',
  'digitize-3d.webp',
  'digidine_3d.glb',
  'login-bg-portrait-poster.jpg',
  'login-bg-landscape-poster.jpg',
  'login-bg-portrait.mp4',
  'login-bg-landscape.mp4',
  'settled-banner-poster.jpg',
  'settled-banner.mp4',
];

export const getBundledMediaUrls = () => {
  const base = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return BUNDLED_MEDIA_FILES.map((file) => `${normalizedBase}${file}`);
};

const readMediaMeta = () => {
  const meta = readJsonStorage(MEDIA_META_KEY, null);
  return meta && typeof meta === 'object' ? meta : { assets: {}, prewarmedAt: null };
};

export const prewarmBundledMedia = async ({ force = false } = {}) => {
  if (inFlightMediaPrewarm) return inFlightMediaPrewarm;

  inFlightMediaPrewarm = (async () => {
    const cacheStorage = safeGetCaches();
    if (typeof fetch !== 'function') return readMediaMeta();

    const existing = readMediaMeta();
    if (!force && existing.prewarmedAt && Object.keys(existing.assets || {}).length >= BUNDLED_MEDIA_FILES.length) {
      return existing;
    }

    const urls = getBundledMediaUrls();
    const assets = { ...(existing.assets || {}) };
    const cache = cacheStorage ? await cacheStorage.open(MEDIA_CACHE_NAME).catch(() => null) : null;

    await Promise.all(
      urls.map(async (url) => {
        try {
          if (!force && assets[url]?.bytes > 0 && cache) {
            const match = await cache.match(url);
            if (match) return;
          }
          const res = await fetch(url);
          if (!res || !res.ok) return;
          const clone = res.clone();
          const buf = await res.arrayBuffer();
          const bytes = buf.byteLength;
          if (cache) {
            await cache.put(url, clone);
          }
          assets[url] = { bytes, cachedAt: Date.now() };
        } catch {
          // Ignore individual asset preload failures (e.g. offline first run).
        }
      }),
    );

    const nextMeta = {
      assets,
      prewarmedAt: Object.keys(assets).length > 0 ? Date.now() : existing.prewarmedAt,
    };
    writeJsonStorage(MEDIA_META_KEY, nextMeta);
    notifyCacheStatsChanged();
    return nextMeta;
  })();

  try {
    return await inFlightMediaPrewarm;
  } finally {
    inFlightMediaPrewarm = null;
  }
};

export const clearMediaCache = async () => {
  removeStorageKey(MEDIA_META_KEY);
  const cacheStorage = safeGetCaches();
  if (cacheStorage) {
    try {
      await cacheStorage.delete(MEDIA_CACHE_NAME);
    } catch {
      // Ignore CacheStorage delete errors.
    }
  }
  notifyCacheStatsChanged();
};

// --- Aggregated Cache Stats & Full Cache Clear ---

export const getCacheStats = () => {
  const storage = safeGetStorage();
  const menuRaw = storage ? storage.getItem(MENU_CACHE_KEY) : null;
  const menuSnapshot = readMenuSnapshot();
  const menuBytes = utf8ByteLength(menuRaw);

  const settingsRaw = storage ? storage.getItem(SETTINGS_CACHE_KEY) : null;
  const settingsBytes = utf8ByteLength(settingsRaw);

  const imageMeta = readImageMeta();
  const imageEntries = Object.values(imageMeta);
  const imagesCount = imageEntries.length;
  const imageBytes = imageEntries.reduce((sum, entry) => sum + (Number(entry?.bytes) || 0), 0);

  const mediaMeta = readMediaMeta();
  const mediaEntries = Object.values(mediaMeta.assets || {});
  const mediaCount = mediaEntries.length;
  const mediaBytes = mediaEntries.reduce((sum, entry) => sum + (Number(entry?.bytes) || 0), 0);

  return {
    menuItemsCount: menuSnapshot?.menuItems?.length || 0,
    categoriesCount: menuSnapshot?.categories?.length || 0,
    menuBytes,
    menuSavedAt: menuSnapshot?.savedAt || null,
    imagesCount,
    imageBytes,
    mediaCount,
    mediaTotalAssets: BUNDLED_MEDIA_FILES.length,
    mediaBytes,
    mediaPrewarmed: Boolean(mediaMeta.prewarmedAt) && mediaCount > 0,
    settingsBytes,
    totalBytes: menuBytes + imageBytes + mediaBytes + settingsBytes,
  };
};

export const clearAllAppCaches = async () => {
  clearMenuSnapshot();
  clearDashboardSnapshot();
  await Promise.all([
    clearImageCache(),
    clearMediaCache(),
  ]);
  notifyCacheStatsChanged();
};
