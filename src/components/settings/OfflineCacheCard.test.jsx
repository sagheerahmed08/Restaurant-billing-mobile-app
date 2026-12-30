import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('@/contexts/ShopSettingsContext', () => ({
  useShopSettings: () => ({ refreshSettings: vi.fn() }),
}));

vi.mock('@/hooks/useMenu', () => ({
  useMenu: () => ({ fetchMenu: vi.fn() }),
}));

vi.mock('@/components/ui/use-toast', () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock('@/lib/appCache', () => ({
  clearAllAppCaches: vi.fn(),
  formatBytes: (n) => `${n} B`,
  getCacheStats: () => ({
    menuItemsCount: 15,
    categoriesCount: 6,
    menuBytes: 4200,
    imagesCount: 12,
    imageBytes: 350000,
    mediaCount: 10,
    mediaTotalAssets: 10,
    mediaBytes: 1100000,
    mediaPrewarmed: true,
    settingsBytes: 512,
    totalBytes: 1454712,
  }),
  prewarmBundledMedia: vi.fn(),
  prewarmDishImages: vi.fn(),
  subscribeCacheStats: () => () => {},
}));

import OfflineCacheCard from './OfflineCacheCard';

describe('OfflineCacheCard', () => {
  it('renders cached menu, dish photo, and bundled media stats with refresh/clear buttons', () => {
    const html = renderToStaticMarkup(<OfflineCacheCard />);

    expect(html).toContain('Offline Cache &amp; Media');
    expect(html).toContain('15 items · 6 categories');
    expect(html).toContain('12 cached');
    expect(html).toContain('Preloaded');
    expect(html).toContain('Refresh Data');
    expect(html).toContain('Clear Cache');
  });
});
