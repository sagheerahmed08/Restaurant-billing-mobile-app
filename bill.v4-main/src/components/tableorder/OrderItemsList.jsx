import React from 'react';
import { Button } from '@/components/ui/button';
import { Trash2, Minus, Plus } from 'lucide-react';

const OrderItemsList = ({ items, updateItemQuantity, removeItem, settings }) => {
  return (
    <div className="space-y-3">
      {items.map((item) => (
        <div
          key={item.id}
          className={`p-3 rounded-lg flex items-center justify-between transition-all
            ${settings.darkMode ? 'bg-gray-700/50 hover:bg-gray-600/60' : 'bg-gray-100 hover:bg-gray-200/70'}`}
        >
          <div className="flex-grow min-w-0">
            <p className={`font-semibold truncate ${settings.darkMode ? 'text-gray-100' : 'text-gray-800'}`}>
              {item.item_name}{item.variant_name ? ` (${item.variant_name})` : ''}
            </p>
            <p className={`text-xs ${settings.darkMode ? 'text-gray-300' : 'text-gray-600'}`}>
              {settings.currency.symbol}{item.unit_price.toFixed(2)} x {item.quantity} = {settings.currency.symbol}{item.total_price.toFixed(2)}
            </p>
          </div>
          <div className="flex items-center space-x-1.5 ml-2 shrink-0">
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => updateItemQuantity(item.id, item.quantity - 1)}>
              <Minus className="w-3 h-3" />
            </Button>
            <span className="w-6 text-center text-sm font-medium">{item.quantity}</span>
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => updateItemQuantity(item.id, item.quantity + 1)}>
              <Plus className="w-3 h-3" />
            </Button>
            <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 hover:bg-red-100 dark:hover:bg-red-700/30" onClick={() => removeItem(item.id)}>
              <Trash2 className="w-3 h-3" />
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
};

export default OrderItemsList;
