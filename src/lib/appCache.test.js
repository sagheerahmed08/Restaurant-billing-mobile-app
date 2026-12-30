import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  clearAllAppCaches,
  formatBytes,
  getBundledMediaUrls,
  getCacheStats,
  getCachedImageUrl,
  IMAGE_CACHE_NAME,
  MEDIA_CACHE_NAME,
  peekCachedImageUrl,
  prewarmBundledMedia,
  prewarmDishImages,
  readDashboardSnapshot,
  readMenuSnapshot,
  saveDashboardSnapshot,
  saveMenuSnapshot,
} from './appCache';

const createMemoryStorage = () => {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)); },
    removeItem: (key) => { store.delete(key); },
    clear: () => { store.clear(); },
  };
};

const createMockCacheStorage = () => {
  const buckets = new Map();
  return {
    buckets,
    open: vi.fn(async (name) => {
      if (!buckets.has(name)) buckets.set(name, new Map());
      const bucket = buckets.get(name);
      return {
        match: vi.fn(async (key) => bucket.get(key) || undefined),
        put: vi.fn(async (key, response) => { bucket.set(key, response); }),
      };
    }),
    delete: vi.fn(async (name) => buckets.delete(name)),
  };
};

describe('appCache', () => {
  let storage;
  let mockCaches;
  let objectCounter;

  beforeEach(async () => {
    storage = createMemoryStorage();
    mockCaches = createMockCacheStorage();
    objectCounter = 0;

    globalThis.window = {
      localStorage: storage,
      caches: mockCaches,
    };
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => `blob:mock-${++objectCounter}`),
      revokeObjectURL: vi.fn(),
    });
    await clearAllAppCaches();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete globalThis.window;
  });

  it('formats byte sizes cleanly', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(2.4 * 1024 * 1024)).toBe('2.4 MB');
  });

  it('persists and reads menu snapshots and includes them in stats', () => {
    const saved = saveMenuSnapshot({
      menuItems: [
        { id: '1', name: 'Al Faham', price: 500 },
        { id: '2', name: 'BBQ', price: 250 },
      ],
      categories: [{ id: 'c1', name: 'Grill' }],
      savedAt: 1700000000000,
    });

    expect(saved).toBe(true);
    const read = readMenuSnapshot();
    expect(read.menuItems).toHaveLength(2);
    expect(read.categories).toHaveLength(1);
    expect(read.savedAt).toBe(1700000000000);

    const stats = getCacheStats();
    expect(stats.menuItemsCount).toBe(2);
    expect(stats.categoriesCount).toBe(1);
    expect(stats.menuBytes).toBeGreaterThan(0);
  });

  it('caches CORS dish images in CacheStorage and serves instant blob URLs on repeat lookups', async () => {
    const imageBytes = new Uint8Array(2048);
    const mockResponse = () => ({
      ok: true,
      type: 'cors',
      clone: () => mockResponse(),
      blob: async () => new Blob([imageBytes], { type: 'image/jpeg' }),
    });
    const fetchMock = vi.fn(async () => mockResponse());
    vi.stubGlobal('fetch', fetchMock);

    const url = 'https://cdn.example.com/dishes/alfaham.jpg';
    const first = await getCachedImageUrl(url);
    expect(first).toBe('blob:mock-1');
    expect(peekCachedImageUrl(url)).toBe('blob:mock-1');

    const second = await getCachedImageUrl(url);
    expect(second).toBe('blob:mock-1');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mockCaches.buckets.get(IMAGE_CACHE_NAME)?.has(url)).toBe(true);

    const stats = getCacheStats();
    expect(stats.imagesCount).toBe(1);
    expect(stats.imageBytes).toBe(2048);
  });

  it('falls back to opaque no-cors caching when an image host rejects CORS', async () => {
    const fetchMock = vi.fn(async (_url, init) => {
      if (init?.mode === 'cors') {
        throw new TypeError('CORS blocked');
      }
      return { ok: false, type: 'opaque' };
    });
    vi.stubGlobal('fetch', fetchMock);

    const url = 'https://thirdparty.example.com/dish.png';
    const resolved = await getCachedImageUrl(url);
    expect(resolved).toBe(url);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(mockCaches.buckets.get(IMAGE_CACHE_NAME)?.has(url)).toBe(true);

    const stats = getCacheStats();
    expect(stats.imagesCount).toBe(1);
  });

  it('prewarms menu images and bundled media assets and clears everything cleanly', async () => {
    const assetBytes = new Uint8Array(4096).buffer;
    const fetchMock = vi.fn(async (url) => {
      if (String(url).startsWith('https://')) {
        const res = {
          ok: true,
          type: 'cors',
          clone: () => ({ ok: true, type: 'cors' }),
          blob: async () => new Blob([new Uint8Array(1024)], { type: 'image/webp' }),
        };
        return res;
      }
      return {
        ok: true,
        type: 'basic',
        clone: () => ({ ok: true, type: 'basic' }),
        arrayBuffer: async () => assetBytes,
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    await prewarmDishImages([
      { id: '1', image_url: 'https://cdn.example.com/a.webp' },
      { id: '2', image_url: 'https://cdn.example.com/a.webp' },
      { id: '3', image_url: '' },
    ]);

    const mediaUrls = getBundledMediaUrls();
    await prewarmBundledMedia();

    const statsBeforeClear = getCacheStats();
    expect(statsBeforeClear.imagesCount).toBe(1);
    expect(statsBeforeClear.mediaPrewarmed).toBe(true);
    expect(statsBeforeClear.mediaCount).toBe(mediaUrls.length);
    expect(statsBeforeClear.mediaBytes).toBe(mediaUrls.length * 4096);
    expect(mockCaches.buckets.has(MEDIA_CACHE_NAME)).toBe(true);

    await clearAllAppCaches();

    const statsAfterClear = getCacheStats();
    expect(statsAfterClear.menuItemsCount).toBe(0);
    expect(statsAfterClear.imagesCount).toBe(0);
    expect(statsAfterClear.mediaCount).toBe(0);
    expect(statsAfterClear.mediaPrewarmed).toBe(false);
    expect(statsAfterClear.totalBytes).toBe(0);
  });

  it('persists dashboard snapshots only for the matching calendar day and clears them cleanly', async () => {
    saveDashboardSnapshot({
      todaysOrders: [{ id: 'ord-1', total_amount: 312 }],
      yesterdayRevenue: 500,
      openOrdersCount: 1,
      openDineInCount: 1,
      openTakeawayCount: 0,
      savedAt: 1700000000000,
    });

    const cached = readDashboardSnapshot();
    expect(cached).not.toBeNull();
    expect(cached.todaysOrders).toHaveLength(1);
    expect(cached.yesterdayRevenue).toBe(500);

    // Simulate stale snapshot from another day
    storage.setItem('digibill.dashboard_snapshot.v1', JSON.stringify({
      todaysOrders: [{ id: 'old-1', total_amount: 100 }],
      day: '1999-01-01',
    }));
    expect(readDashboardSnapshot()).toBeNull();

    saveDashboardSnapshot({
      todaysOrders: [{ id: 'ord-2', total_amount: 420 }],
      yesterdayRevenue: 100,
      openOrdersCount: 0,
      openDineInCount: 0,
      openTakeawayCount: 0,
    });
    await clearAllAppCaches();
    expect(readDashboardSnapshot()).toBeNull();
  });
});
