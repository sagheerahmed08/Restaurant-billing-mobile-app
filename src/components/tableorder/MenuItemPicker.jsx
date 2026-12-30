import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, SearchX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import SearchInput from '@/components/shared/SearchInput';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import FilterPills from '@/components/shared/FilterPills';
import { AnimatedList, AnimatedListItem } from '@/components/ui/animated-list';
import { formatMoney } from '@/lib/format';
import { tapLight } from '@/lib/haptics';
import { compareCategoryNames, isOtherCategoryName } from '@/lib/menuCategories';

const UNCATEGORISED = '__other__';

// The menu shows exactly four rows. Sizing it in px from the card height rather
// than a viewport fraction keeps that true on any screen: a vh value that fits
// four rows on a phone shows five on a laptop and two on a short window.
const CARD_H = 68;
const ROW_GAP = 12;
const GRID_H = CARD_H * 4 + ROW_GAP * 3; // 308px

/*
  The dish photo. image_url is whatever link was pasted into the menu, so it
  can be big, slow, broken or hosted somewhere that refuses hotlinking:
  - the frame has a fixed shape, so cards never jump while photos arrive;
  - it loads lazily (only cards scrolled near the view) and decodes off the
    main thread, so a long menu doesn't stall taps;
  - no referrer is sent, which lets many hotlink-protected hosts serve it;
  - while loading it shows a quiet placeholder, then fades the photo in;
  - with no photo, or one that fails, it shows the dish's initial instead.
*/
const DishPhoto = memo(({ src, name, className = '' }) => {
  // Callers key this by src, so a new photo gets fresh state.
  const [state, setState] = useState(src ? 'loading' : 'none');
  // A cached photo can finish loading before React is listening; catch that
  // on mount instead of leaving the placeholder up forever.
  const imgRef = useCallback((el) => {
    if (el && el.complete) setState(el.naturalWidth > 0 ? 'loaded' : 'error');
  }, []);
  const initial = (name || '?').trim().charAt(0).toUpperCase();

  return (
    <div className={`relative overflow-hidden bg-muted ${className}`} aria-hidden="true">
      {state !== 'none' && state !== 'error' && (
        <img
          ref={imgRef}
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          fetchpriority="low"
          referrerPolicy="no-referrer"
          draggable={false}
          onLoad={() => setState('loaded')}
          onError={() => setState('error')}
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${state === 'loaded' ? 'opacity-100' : 'opacity-0'}`}
        />
      )}
      {state === 'loading' && <div className="absolute inset-0 animate-pulse bg-muted-foreground/10" />}
      {(state === 'none' || state === 'error') && (
        <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-primary/15 to-primary/5">
          <span className="text-2xl font-bold text-primary/60 select-none">{initial}</span>
        </div>
      )}
    </div>
  );
});
DishPhoto.displayName = 'DishPhoto';

const priceLabel = (item, currency) => {
  const variants = item.menu_item_variants || [];
  return variants.length > 0
    ? `${formatMoney(Math.min(...variants.map((v) => v.price)), currency)}+`
    : formatMoney(item.price, currency);
};

// Compact card: a fixed 68px row with a small square photo (Edit order dialog).
const MenuItemCard = memo(({ item, currency, isHighlighted, onSelect }) => (
  <button
    type="button"
    onClick={() => onSelect(item)}
    aria-label={`Add ${item.name}`}
    style={{ height: CARD_H }}
    className={`w-full h-full text-left rounded-xl border bg-card p-2 flex items-center gap-2.5 transition-colors ${
      isHighlighted ? 'border-primary bg-primary/10' : 'border-border'
    }`}
  >
    <DishPhoto key={item.image_url || 'none'} src={item.image_url} name={item.name} className="w-12 h-12 rounded-lg shrink-0" />
    <div className="min-w-0 flex-1 flex flex-col justify-between self-stretch py-0.5">
      <p className="font-medium text-sm leading-tight truncate">{item.name}</p>
      <div className="flex items-center justify-between gap-1">
        <span className="text-sm font-semibold text-primary tabular-nums truncate">{priceLabel(item, currency)}</span>
        <span className="w-6 h-6 shrink-0 rounded-full bg-primary/10 text-primary flex items-center justify-center">
          <Plus className="w-3.5 h-3.5" />
        </span>
      </div>
    </div>
  </button>
));
MenuItemCard.displayName = 'MenuItemCard';

// Photo card for the ordering screen: the photo leads, since staff spot a dish
// by its look faster than by reading. The whole card is the tap target.
const MenuPhotoCard = memo(({ item, currency, isHighlighted, onSelect }) => (
  <button
    type="button"
    onClick={() => onSelect(item)}
    aria-label={`Add ${item.name}`}
    className={`group w-full h-full text-left rounded-xl border bg-card overflow-hidden flex flex-col transition-colors ${
      isHighlighted ? 'border-primary ring-2 ring-primary/40' : 'border-border [@media(hover:hover)]:hover:border-primary/50'
    }`}
  >
    <DishPhoto key={item.image_url || 'none'} src={item.image_url} name={item.name} className="w-full aspect-[2/1] sm:aspect-[16/9] shrink-0" />
    <div className="flex-1 flex flex-col gap-1.5 px-2.5 pt-2 pb-2">
      {/* Long names wrap to a second line rather than truncate; cards in a
          row still match because the grid stretches them to the tallest. */}
      <p className="font-medium text-sm leading-tight line-clamp-2" title={item.name}>{item.name}</p>
      <div className="mt-auto flex items-center justify-between gap-1">
        <span className="text-sm font-semibold text-primary tabular-nums truncate">{priceLabel(item, currency)}</span>
        <span className={`w-7 h-7 shrink-0 rounded-full flex items-center justify-center transition-colors ${
          isHighlighted ? 'bg-primary text-primary-foreground' : 'bg-primary/10 text-primary'
        }`}>
          <Plus className="w-4 h-4" />
        </span>
      </div>
    </div>
  </button>
));
MenuPhotoCard.displayName = 'MenuPhotoCard';

/**
 * `fill`: the picker takes the height its parent gives it and the item grid
 * scrolls inside, with as many columns as fit (the ordering screen). Without
 * it the grid is a fixed four rows tall (the Edit order dialog).
 */
const MenuItemPicker = ({ menuItems, onAdd, settings, fill = false }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [pendingItem, setPendingItem] = useState(null);
  const [selectedVariantName, setSelectedVariantName] = useState('');
  const [justAdded, setJustAdded] = useState(null);
  const flashTimer = useRef(null);

  useEffect(() => () => {
    if (flashTimer.current) clearTimeout(flashTimer.current);
  }, []);

  const availableItems = useMemo(
    () => menuItems.filter((item) => item.is_available),
    [menuItems]
  );

  // Only offer categories that actually have something orderable in them, so
  // the row never contains a tab that leads to an empty list.
  const categoryOptions = useMemo(() => {
    const counts = new Map();
    availableItems.forEach((item) => {
      const raw = String(item.category || '').trim();
      const key = !raw || isOtherCategoryName(raw) ? UNCATEGORISED : raw;
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    const named = [...counts.entries()]
      .filter(([key]) => key !== UNCATEGORISED)
      .sort(([a], [b]) => compareCategoryNames(a, b))
      .map(([key, count]) => ({ value: key, label: key, count }));
    const other = counts.get(UNCATEGORISED);
    return [
      { value: 'all', label: 'All', count: availableItems.length },
      ...named,
      ...(other ? [{ value: UNCATEGORISED, label: 'Other', count: other }] : []),
    ];
  }, [availableItems]);

  const filteredItems = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    return availableItems.filter((item) => {
      if (category === UNCATEGORISED) {
        if (item.category && !isOtherCategoryName(item.category)) return false;
      } else if (category !== 'all' && item.category !== category) {
        return false;
      }
      if (!term) return true;
      return item.name.toLowerCase().includes(term)
        || (item.category || '').toLowerCase().includes(term);
    });
  }, [availableItems, category, searchQuery]);

  // Brief highlight on the card instead of a toast per tap: adding six items
  // shouldn't mean dismissing six notifications.
  const flash = useCallback((id) => {
    setJustAdded(id);
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setJustAdded((current) => (current === id ? null : current)), 260);
  }, []);

  const handleItemClick = useCallback((item) => {
    tapLight();
    if (item.menu_item_variants && item.menu_item_variants.length > 0) {
      setPendingItem(item);
      setSelectedVariantName(item.menu_item_variants[0].name);
    } else {
      onAdd(item, null);
      flash(item.id);
    }
  }, [flash, onAdd]);

  const confirmVariant = () => {
    tapLight();
    const variant = pendingItem.menu_item_variants.find((v) => v.name === selectedVariantName);
    onAdd(pendingItem, variant);
    flash(pendingItem.id);
    setPendingItem(null);
  };

  const isFiltered = searchQuery.trim() || category !== 'all';
  const CardComponent = fill ? MenuPhotoCard : MenuItemCard;

  return (
    <div className={fill ? 'flex flex-col gap-3 h-full min-h-0' : 'space-y-3'}>
      <SearchInput
        value={searchQuery}
        onChange={setSearchQuery}
        placeholder="Search menu..."
        inputClassName="h-10 rounded-xl bg-card"
      />

      {categoryOptions.length > 2 && (
        <FilterPills
          ariaLabel="Menu category"
          value={category}
          onChange={setCategory}
          options={categoryOptions}
        />
      )}

      {filteredItems.length === 0 ? (
        // Matches the grid height so filtering to nothing doesn't shift the
        // order section up and back down again.
        <div
          className={`flex flex-col items-center justify-center text-center text-muted-foreground rounded-xl border border-border/60 bg-card/40 ${fill ? 'flex-1 min-h-[10rem]' : ''}`}
          style={fill ? undefined : { height: GRID_H }}
        >
          <SearchX className="w-9 h-9 mb-2 opacity-40" />
          <p className="text-sm font-medium">No menu items found</p>
          <p className="text-xs mt-0.5">Try a different search term.</p>
          {isFiltered && (
            <Button
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() => { setSearchQuery(''); setCategory('all'); }}
            >
              Clear filters
            </Button>
          )}
        </div>
      ) : (
        <div
          className={`overflow-y-auto overscroll-contain custom-scrollbar pr-1.5 ${fill ? 'flex-1 min-h-0 scroll-fade-y' : ''}`}
          style={fill ? undefined : { height: GRID_H }}
        >
          {/* Fill mode: as many ~9rem columns as the width allows — two on a
              phone, three or four on a tablet — instead of a fixed count. */}
          <AnimatedList
            className={fill ? 'grid grid-cols-[repeat(auto-fill,minmax(min(8.5rem,100%),1fr))] content-start' : 'grid grid-cols-2 sm:grid-cols-3'}
            style={{ gap: ROW_GAP }}
          >
            {filteredItems.map((item) => (
              <AnimatedListItem key={item.id} className="min-w-0">
                <CardComponent
                  item={item}
                  currency={settings.currency}
                  isHighlighted={justAdded === item.id}
                  onSelect={handleItemClick}
                />
              </AnimatedListItem>
            ))}
          </AnimatedList>
        </div>
      )}

      <Dialog open={!!pendingItem} onOpenChange={(open) => !open && setPendingItem(null)}>
        <DialogContent className="sm:max-w-[420px] rounded-2xl gap-5">
          <DialogHeader className="text-left space-y-1.5">
            <DialogTitle className="text-lg font-semibold leading-snug">
              Select Variant for {pendingItem?.name}
            </DialogTitle>
            <DialogDescription>
              Choose a portion or option before adding to this order.
            </DialogDescription>
          </DialogHeader>
          {pendingItem && (
            <RadioGroup
              value={selectedVariantName}
              onValueChange={setSelectedVariantName}
              className="grid gap-3 py-1"
            >
              {pendingItem.menu_item_variants.map((v) => {
                const isSelected = selectedVariantName === v.name;
                return (
                  <Label
                    key={v.name}
                    htmlFor={`variant-${v.name}`}
                    className={`flex items-center justify-between gap-4 px-4 py-3.5 rounded-xl border cursor-pointer transition-all min-h-[52px] ${
                      isSelected
                        ? 'bg-primary/10 border-primary ring-1 ring-primary shadow-sm'
                        : 'border-border/80 bg-card/50 hover:bg-muted/60 hover:border-border'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <RadioGroupItem value={v.name} id={`variant-${v.name}`} className="sr-only peer" />
                      <span
                        aria-hidden="true"
                        className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 ${
                          isSelected ? 'border-primary bg-primary' : 'border-muted-foreground/50'
                        }`}
                      >
                        {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-primary-foreground" />}
                      </span>
                      <span className="font-semibold text-[15px] leading-snug truncate">{v.name}</span>
                    </div>
                    <span className={`text-sm font-semibold tabular-nums shrink-0 ${isSelected ? 'text-primary' : 'text-foreground/90'}`}>
                      {formatMoney(v.price, settings.currency)}
                    </span>
                  </Label>
                );
              })}
            </RadioGroup>
          )}
          <DialogFooter className="pt-2 gap-3 sm:gap-3">
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="w-full sm:flex-1 rounded-xl"
              onClick={() => setPendingItem(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="lg"
              className="w-full sm:flex-1 rounded-xl"
              onClick={confirmVariant}
              disabled={!selectedVariantName}
            >
              Add to Order
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default MenuItemPicker;
