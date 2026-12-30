import React, { useEffect, useState } from 'react';
import { HardDrive, RefreshCw, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { useMenu } from '@/hooks/useMenu';
import {
  clearAllAppCaches,
  formatBytes,
  getCacheStats,
  prewarmBundledMedia,
  prewarmDishImages,
  subscribeCacheStats,
} from '@/lib/appCache';
import { tapLight } from '@/lib/haptics';

const OfflineCacheCard = () => {
  const { refreshSettings } = useShopSettings();
  const { fetchMenu } = useMenu();
  const { toast } = useToast();

  const [stats, setStats] = useState(() => getCacheStats());
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  useEffect(() => {
    setStats(getCacheStats());
    return subscribeCacheStats(() => {
      setStats(getCacheStats());
    });
  }, []);

  const handleRefresh = async () => {
    if (busy) return;
    tapLight();
    setBusy(true);
    try {
      await refreshSettings?.();
      const res = await fetchMenu();
      const latestItems = res?.data?.menuItems || [];
      await Promise.all([
        prewarmDishImages(latestItems),
        prewarmBundledMedia({ force: true }),
      ]);
      const next = getCacheStats();
      setStats(next);
      const summary = `Synced ${next.menuItemsCount} items · ${next.imagesCount} photos (${formatBytes(next.totalBytes)}).`;
      setStatusMessage(summary);
      toast({ title: 'Cache refreshed', description: summary });
    } catch (err) {
      toast({
        title: 'Refresh failed',
        description: err?.message || 'Unable to sync offline cache right now.',
        variant: 'destructive',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleClear = async () => {
    if (busy) return;
    tapLight();
    setBusy(true);
    try {
      await clearAllAppCaches();
      const next = getCacheStats();
      setStats(next);
      const summary = 'Menu, dish photo, and media caches cleared.';
      setStatusMessage(summary);
      toast({ title: 'Cache cleared', description: 'Tap Refresh Data anytime to re-sync offline assets.' });
    } catch (err) {
      toast({
        title: 'Clear failed',
        description: err?.message || 'Could not clear cached files.',
        variant: 'destructive',
      });
    } finally {
      setBusy(false);
    }
  };

  const photoValue = stats.imagesCount > 0
    ? `${stats.imagesCount} cached${stats.imageBytes > 0 ? ` · ${formatBytes(stats.imageBytes)}` : ''}`
    : '0 cached';

  const mediaValue = stats.mediaPrewarmed
    ? `Preloaded · ${formatBytes(stats.mediaBytes)}`
    : 'Ready';

  return (
    <div>
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide px-1 mb-2">
        Offline Cache &amp; Media
      </p>
      <div className="rounded-2xl bg-card border border-border p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <HardDrive className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-sm">Cached Storage</p>
              <p className="text-xs text-muted-foreground truncate">
                Menu, photos, 3D logos &amp; banners
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-primary/10 text-primary text-xs font-bold tabular-nums shrink-0">
            {formatBytes(stats.totalBytes)}
          </span>
        </div>

        <div className="rounded-xl border border-border/70 bg-muted/30 divide-y divide-border/60 px-3">
          <div className="flex items-center justify-between py-2.5 text-sm">
            <span className="text-muted-foreground">Menu &amp; Categories</span>
            <span className="font-medium tabular-nums">
              {stats.menuItemsCount} items · {stats.categoriesCount} categories
            </span>
          </div>
          <div className="flex items-center justify-between py-2.5 text-sm">
            <span className="text-muted-foreground">Dish Photos</span>
            <span className="font-medium tabular-nums">{photoValue}</span>
          </div>
          <div className="flex items-center justify-between py-2.5 text-sm">
            <span className="text-muted-foreground">3D Logos &amp; Videos</span>
            <span className="font-medium tabular-nums">{mediaValue}</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 pt-1">
          <Button
            type="button"
            variant="outline"
            onClick={handleRefresh}
            disabled={busy}
            className="h-11 rounded-xl border-primary/35 bg-primary/10 text-primary hover:bg-primary/15"
          >
            <RefreshCw className={`w-4 h-4 mr-2 shrink-0 ${busy ? 'animate-spin' : ''}`} />
            Refresh Data
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={handleClear}
            disabled={busy}
            className="h-11 rounded-xl border-destructive/35 bg-destructive/10 text-destructive hover:bg-destructive/15"
          >
            <Trash2 className="w-4 h-4 mr-2 shrink-0" />
            Clear Cache
          </Button>
        </div>

        <p className="text-xs text-muted-foreground leading-relaxed">
          {statusMessage || 'Menu items, dish images, shop settings, and bundled animations load instantly offline and sync silently in the background.'}
        </p>
      </div>
    </div>
  );
};

export default OfflineCacheCard;
