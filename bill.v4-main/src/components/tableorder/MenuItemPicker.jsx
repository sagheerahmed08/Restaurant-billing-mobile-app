import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { PlusCircle, Search, UtensilsCrossed } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';

const MenuItemPicker = ({ menuItems, onAdd, settings }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [pendingItem, setPendingItem] = useState(null);
  const [selectedVariantName, setSelectedVariantName] = useState('');

  const availableItems = menuItems.filter((item) => item.is_available);
  const filteredItems = availableItems.filter((item) =>
    item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (item.category || '').toLowerCase().includes(searchQuery.toLowerCase())
  );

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

      {filteredItems.length === 0 ? (
        <div className="text-center py-10 text-gray-500">
          <UtensilsCrossed className="w-12 h-12 mx-auto mb-3 opacity-40" />
          <p>No matching menu items.</p>
        </div>
      ) : (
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
