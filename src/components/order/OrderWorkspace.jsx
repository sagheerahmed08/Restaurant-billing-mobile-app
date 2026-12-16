import React from 'react';
import { ArrowLeft, ArrowRight, ShoppingCart, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatMoney } from '@/lib/format';
import { tapMedium } from '@/lib/haptics';
import MenuItemPicker from '@/components/tableorder/MenuItemPicker';
import OrderItemsList from '@/components/tableorder/OrderItemsList';

/**
 * The ordering screen shared by dine-in and takeaway. Only the header text and
 * the optional header action differ between them; everything below — search,
 * categories, the four-row menu grid, the order list and the totals bar — is
 * this one component, so the two can't drift apart.
 */
const OrderWorkspace = ({
  title,
  subtitle,
  onBack,
  headerAction,
  menuItems,
  onAddItem,
  items,
  updateItemQuantity,
  removeItem,
  settings,
  total,
  onNext,
  nextLabel = 'Next: Payment',
  onCloseOrder,
}) => {
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    // Small trailing gap only: the order list scrolls internally, so the page
    // never grows long enough to need the sticky bar to float over rows.
    <div className="max-w-3xl lg:max-w-6xl mx-auto space-y-4 pb-2">
      <header className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2 min-w-0">
          <button
            onClick={onBack}
            aria-label="Back"
            className="tap-safe w-9 h-9 shrink-0 rounded-full flex items-center justify-center hover:bg-muted active:scale-95 transition"
          >
            <ArrowLeft className="w-4.5 h-4.5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight truncate">{title}</h1>
            <p className="text-xs text-muted-foreground truncate">{subtitle}</p>
          </div>
        </div>
        {headerAction}
      </header>

      <div className="space-y-4 lg:grid lg:grid-cols-12 lg:gap-6 lg:space-y-0 lg:items-start">
        {/* No heading here: the search field and item grid are self-evident, and
            the row it occupied is better spent on the menu. */}
        <section aria-label="Add items" className="lg:col-span-7">
          <MenuItemPicker menuItems={menuItems} onAdd={onAddItem} settings={settings} />
        </section>

        <section className="space-y-3 lg:col-span-5 lg:sticky lg:top-6">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold">Order</h2>
              <div className="flex items-center gap-2">
                {itemCount > 0 && (
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {itemCount} item{itemCount === 1 ? '' : 's'}
                  </span>
                )}
                {/* Sits beside the count rather than next to Next: Payment — it is
                    the way out of the order, not a step through it. */}
                {onCloseOrder && (
                  <Button
                    variant="ghost"
                    onClick={onCloseOrder}
                    className="tap-safe h-8 px-2.5 text-xs rounded-lg text-destructive hover:text-destructive hover:bg-destructive/10"
                  >
                    <X className="w-3.5 h-3.5 mr-1" /> Close order
                  </Button>
                )}
              </div>
            </div>

            {items.length === 0 ? (
              <div className="rounded-xl border border-border/60 bg-card/40 py-8 lg:py-16 text-center text-muted-foreground">
                <ShoppingCart className="w-9 h-9 mx-auto mb-2 opacity-40" />
                <p className="text-sm font-medium">No items in order</p>
                <p className="text-xs mt-0.5">Add items from the menu {typeof window !== 'undefined' ? 'to build the bill.' : ''}</p>
              </div>
            ) : (
              <OrderItemsList
                items={items}
                updateItemQuantity={updateItemQuantity}
                removeItem={removeItem}
                settings={settings}
              />
            )}
          </div>

          {items.length > 0 && (
            // Deliberately not sticky on mobile. Floating it above the nav covered the order
            // rows behind it on short screens; because the list above scrolls
            // within its own height, a static bar is always on screen anyway.
            <div className="rounded-2xl border border-border bg-card shadow-sm p-3 flex items-center gap-3">
              <div className="min-w-0">
                <p className="text-[11px] text-muted-foreground">{itemCount} item{itemCount === 1 ? '' : 's'}</p>
                <p className="text-lg font-bold tabular-nums leading-tight">
                  {formatMoney(total, settings.currency)}
                </p>
              </div>
              {/* A role that cannot take payment still needs to see the total and
                  keep adding items — it just has no way through to settlement. */}
              {onNext ? (
                <Button className="ml-auto h-11 px-5 rounded-xl" onClick={() => { tapMedium(); onNext(); }}>
                  {nextLabel} <ArrowRight className="w-4 h-4 ml-1.5" />
                </Button>
              ) : (
                <span className="ml-auto text-xs text-muted-foreground text-right max-w-[9rem]">
                  Ask a cashier to settle this bill
                </span>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export default OrderWorkspace;
