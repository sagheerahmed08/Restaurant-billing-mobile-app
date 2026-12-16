import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Trash2, Minus, Plus } from 'lucide-react';

const OrderItemsList = ({ items, updateItemQuantity, removeItem, settings }) => (
  // Caps at roughly four rows and scrolls beyond, so a long order can't push
  // the bill section off the screen.
  <div className="space-y-2 max-h-[248px] lg:max-h-[400px] overflow-y-auto overscroll-contain custom-scrollbar pr-1">
    <AnimatePresence initial={false}>
      {items.map((item) => (
        <motion.div
          key={item.id}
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
            <p className="text-[11px] text-muted-foreground tabular-nums">
              {settings.currency.symbol}{Number(item.unit_price).toFixed(2)} × {item.quantity} = {settings.currency.symbol}{Number(item.total_price).toFixed(2)}
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => updateItemQuantity(item.id, item.quantity - 1)}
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
              onClick={() => updateItemQuantity(item.id, item.quantity + 1)}
              aria-label={`Increase ${item.item_name}`}
              className="tap-safe w-9 h-9 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-background active:scale-95 transition"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => removeItem(item.id)}
              aria-label={`Remove ${item.item_name}`}
              className="tap-safe w-9 h-9 rounded-lg flex items-center justify-center text-destructive hover:bg-destructive/10 active:scale-95 transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </motion.div>
      ))}
    </AnimatePresence>
  </div>
);

export default OrderItemsList;
