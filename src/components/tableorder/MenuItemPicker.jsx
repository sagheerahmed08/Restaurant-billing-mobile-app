import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { PlusCircle, Search, UtensilsCrossed } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import FilterPills from '@/components/shared/FilterPills';

const UNCATEGORISED = '__other__';

const MenuItemPicker = ({ menuItems, onAdd, settings }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [pendingItem, setPendingItem] = useState(null);
  const [selectedVariantName, setSelectedVariantName] = useState('');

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

  const handleItemClick = (item) => {
    if (item.menu_item_variants && item.menu_item_variants.length > 0) {
      setPendingItem(item);
      setSelectedVariantName(item.menu_item_variants[0].name);
    } else {
      onAdd(item, null);
    }
  };

  const confirmVariant = () => {
    const variant = pendingItem.menu_item_variants.find((v) => v.name === selectedVariantName);
    onAdd(pendingItem, variant);
    setPendingItem(null);
  };

  return (
    <div className="space-y-4">
      <div className="relative">
        <Input
          type="text"
          placeholder="Search menu..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="pl-10"
        />
        <Search className="w-5 h-5 absolute left-3 top-2.5 text-gray-400" />
      </div>

      {categoryOptions.length > 2 && (
        <FilterPills
          ariaLabel="Menu category"
          value={category}
          onChange={setCategory}
          options={categoryOptions}
        />
      )}

      {filteredItems.length === 0 ? (
        // Same fixed height as the grid, so a search that matches nothing
        // doesn't shift the order summary up and then back down again.
        <div className="h-[30vh] min-h-[11rem] flex flex-col items-center justify-center text-center text-muted-foreground">
          <UtensilsCrossed className="w-12 h-12 mx-auto mb-3 opacity-40" />
          <p>No matching menu items.</p>
          {(searchQuery || category !== 'all') && (
            <Button
              variant="outline"
              className="mt-3"
              onClick={() => { setSearchQuery(''); setCategory('all'); }}
            >
              Clear filters
            </Button>
          )}
        </div>
      ) : (
        // The menu scrolls inside a fixed frame instead of growing with the
        // item count, so the order summary underneath keeps its place on the
        // screen however large the menu gets. Search and the category row sit
        // outside the frame and stay put while the items scroll.
        <div className="h-[30vh] min-h-[11rem] overflow-y-auto overscroll-contain custom-scrollbar -mx-1 px-1 py-0.5">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {filteredItems.map((item) => {
            const displayPrice = item.menu_item_variants?.length > 0
              ? `${settings.currency.symbol}${Math.min(...item.menu_item_variants.map((v) => v.price)).toFixed(2)}+`
              : `${settings.currency.symbol}${item.price.toFixed(2)}`;
            return (
              <motion.button
                key={item.id}
                whileTap={{ scale: 0.97 }}
                onClick={() => handleItemClick(item)}
                className={`text-left p-3 rounded-lg border transition-all ${settings.darkMode ? 'border-gray-700 hover:bg-gray-700/50' : 'border-gray-200 hover:bg-gray-100/70'}`}
              >
                <p className={`font-medium truncate ${settings.darkMode ? 'text-gray-100' : 'text-gray-800'}`}>{item.name}</p>
                <div className="flex items-center justify-between mt-1">
                  <span className={`text-sm font-semibold ${settings.darkMode ? 'text-primary-foreground' : 'text-primary'}`}>{displayPrice}</span>
                  <PlusCircle className="w-4 h-4 text-primary" />
                </div>
              </motion.button>
            );
            })}
          </div>
        </div>
      )}

      <Dialog open={!!pendingItem} onOpenChange={(open) => !open && setPendingItem(null)}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>Select Variant for {pendingItem?.name}</DialogTitle>
          </DialogHeader>
          {pendingItem && (
            <RadioGroup value={selectedVariantName} onValueChange={setSelectedVariantName} className="space-y-2 py-2">
              {pendingItem.menu_item_variants.map((v) => (
                <Label
                  key={v.name}
                  htmlFor={`variant-${v.name}`}
                  className={`flex items-center justify-between p-3 rounded-lg border cursor-pointer transition-all
                    ${settings.darkMode ? 'border-gray-700 hover:bg-gray-700/50' : 'border-gray-200 hover:bg-gray-100/70'}
                    ${selectedVariantName === v.name ? (settings.darkMode ? 'bg-gray-700 border-primary ring-1 ring-primary' : 'bg-primary/10 border-primary ring-1 ring-primary') : ''}`}
                >
                  <div className="flex items-center space-x-3">
                    <RadioGroupItem value={v.name} id={`variant-${v.name}`} className="sr-only" />
                    <span className="font-medium">{v.name}</span>
                  </div>
                  <span className="text-sm">{settings.currency.symbol}{v.price.toFixed(2)}</span>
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
