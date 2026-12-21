import React, { memo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Trash2, Minus, Plus } from 'lucide-react';
import { formatMoney } from '@/lib/format';
import { tapLight } from '@/lib/haptics';

const OrderItemRow = memo(({ item, currency, updateItemQuantity, removeItem }) => (
  <motion.div
    layout="position"
    initial={{ opacity: 0, y: 8 }}
    animate={{ opacity: 1, y: 0 }}
    exit={{ opacity: 0, x: -16 }}
    transition={{ duration: 0.16 }}
    className="rounded-xl bg-muted/40 border border-border/60 px-3 py-2 flex items-center gap-2"
  >
    <div className="flex-1 min-w-0">
      <p className="font-semibold text-sm [overflow-wrap:anywhere]">
        {item.item_name}{item.variant_name ? ` (${item.variant_name})` : ''}
      </p>
      <p className="text-[11px] text-muted-foreground tabular-nums whitespace-nowrap truncate">
        {formatMoney(item.unit_price, currency)} × {item.quantity} = {formatMoney(item.total_price, currency)}
      </p>
    </div>

    <div className="flex items-center gap-1 shrink-0">
      <button
        type="button"
        onClick={() => { tapLight(); updateItemQuantity(item.id, item.quantity - 1); }}
        aria-label={`Decrease ${item.item_name}`}
        className="tap-safe w-9 h-9 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-background active:scale-95 transition"
      >
        <Minus className="w-3.5 h-3.5" />
      </button>
      <motion.span
        key={item.quantity}
        initial={{ scale: 1.2 }}
        animate={{ scale: 1 }}
        transition={{ type: 'spring', stiffness: 500, damping: 24 }}
        className="w-6 text-center text-sm font-bold tabular-nums"
      >
        {item.quantity}
      </motion.span>
      <button
        type="button"
        onClick={() => { tapLight(); updateItemQuantity(item.id, item.quantity + 1); }}
        aria-label={`Increase ${item.item_name}`}
        className="tap-safe w-9 h-9 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-background active:scale-95 transition"
      >
        <Plus className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => { tapLight(); removeItem(item.id); }}
        aria-label={`Remove ${item.item_name}`}
        className="tap-safe w-9 h-9 rounded-lg flex items-center justify-center text-destructive hover:bg-destructive/10 active:scale-95 transition"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  </motion.div>
));
OrderItemRow.displayName = 'OrderItemRow';

// The parent decides the height (the ordering screen gives it whatever is left
// of the screen); the list scrolls inside it, newest rows included.
const OrderItemsList = ({ items, updateItemQuantity, removeItem, settings, className = '' }) => (
  <div className={`space-y-2 overflow-y-auto overscroll-contain custom-scrollbar pr-1 ${className}`}>
    <AnimatePresence initial={false}>
      {items.map((item) => (
        <OrderItemRow
          key={item.id}
          item={item}
          currency={settings.currency}
          updateItemQuantity={updateItemQuantity}
          removeItem={removeItem}
        />
      ))}
    </AnimatePresence>
  </div>
);

export default OrderItemsList;
