import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, SearchX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import SearchInput from '@/components/shared/SearchInput';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import FilterPills from '@/components/shared/FilterPills';
import { formatMoney } from '@/lib/format';
import { tapLight } from '@/lib/haptics';

const UNCATEGORISED = '__other__';

// The menu shows exactly four rows. Sizing it in px from the card height rather
// than a viewport fraction keeps that true on any screen: a vh value that fits
// four rows on a phone shows five on a laptop and two on a short window.
const CARD_H = 68;
const ROW_GAP = 12;
const GRID_H = CARD_H * 4 + ROW_GAP * 3; // 308px

const MenuItemCard = memo(({ item, currency, isHighlighted, onSelect }) => {
  const variants = item.menu_item_variants || [];
  const price = variants.length > 0
    ? `${formatMoney(Math.min(...variants.map((v) => v.price)), currency)}+`
    : formatMoney(item.price, currency);

  return (
    <button
      type="button"
      onClick={() => onSelect(item)}
      aria-label={`Add ${item.name}`}
      style={{ height: CARD_H }}
      className={`text-left rounded-xl border bg-card px-2.5 py-2 flex flex-col justify-between transition-colors active:scale-[.98] ${
        isHighlighted ? 'border-primary bg-primary/10' : 'border-border'
      }`}
    >
      <p className="font-medium text-sm leading-tight truncate">{item.name}</p>
      <div className="flex items-center justify-between gap-1">
        <span className="text-sm font-semibold text-primary tabular-nums truncate">{price}</span>
        <span className="w-6 h-6 shrink-0 rounded-full bg-primary/10 text-primary flex items-center justify-center">
          <Plus className="w-3.5 h-3.5" />
        </span>
      </div>
    </button>
  );
});
MenuItemCard.displayName = 'MenuItemCard';

const MenuItemPicker = ({ menuItems, onAdd, settings }) => {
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
      const key = item.category || UNCATEGORISED;
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    const named = [...counts.entries()]
      .filter(([key]) => key !== UNCATEGORISED)
      .sort(([a], [b]) => a.localeCompare(b))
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
        if (item.category) return false;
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

  return (
    <div className="space-y-3">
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
          className="flex flex-col items-center justify-center text-center text-muted-foreground rounded-xl border border-border/60 bg-card/40"
          style={{ height: GRID_H }}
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
          className="overflow-y-auto overscroll-contain custom-scrollbar pr-1.5 lg:!h-[480px]"
          style={{ height: GRID_H }}
        >
          <div className="grid grid-cols-2 sm:grid-cols-3" style={{ gap: ROW_GAP }}>
            {filteredItems.map((item) => (
              <MenuItemCard
                key={item.id}
                item={item}
                currency={settings.currency}
                isHighlighted={justAdded === item.id}
                onSelect={handleItemClick}
              />
            ))}
          </div>
        </div>
      )}

      <Dialog open={!!pendingItem} onOpenChange={(open) => !open && setPendingItem(null)}>
        <DialogContent className="sm:max-w-[400px] rounded-2xl">
          <DialogHeader>
            <DialogTitle>Select Variant for {pendingItem?.name}</DialogTitle>
          </DialogHeader>
          {pendingItem && (
            <RadioGroup value={selectedVariantName} onValueChange={setSelectedVariantName} className="space-y-2 py-2">
              {pendingItem.menu_item_variants.map((v) => (
                <Label
                  key={v.name}
                  htmlFor={`variant-${v.name}`}
                  className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-colors min-h-[44px] ${
                    selectedVariantName === v.name
                      ? 'bg-primary/10 border-primary ring-1 ring-primary'
                      : 'border-border hover:bg-muted/50'
                  }`}
                >
                  <div className="flex items-center space-x-3">
                    <RadioGroupItem value={v.name} id={`variant-${v.name}`} className="sr-only" />
                    <span className="font-medium">{v.name}</span>
                  </div>
                  <span className="text-sm tabular-nums">{formatMoney(v.price, settings.currency)}</span>
                </Label>
              ))}
            </RadioGroup>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPendingItem(null)}>Cancel</Button>
            <Button onClick={confirmVariant}>Add to Order</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default MenuItemPicker;
