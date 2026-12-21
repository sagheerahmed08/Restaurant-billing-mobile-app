import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronUp, ShoppingCart, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatMoney } from '@/lib/format';
import { tapMedium, tapLight } from '@/lib/haptics';
import MenuItemPicker from '@/components/tableorder/MenuItemPicker';
import OrderItemsList from '@/components/tableorder/OrderItemsList';

/**
 * The ordering screen shared by dine-in and takeaway. Only the header text and
 * the optional header action differ between them.
 *
 * The whole screen is one viewport tall (`.fit-screen`), so nothing scrolls
 * the page: the menu grid and the order list each scroll inside their own box.
 *
 * - Landscape tablet and up: menu on the left, the order as one full-height
 *   panel on the right (list in the middle, total and Next pinned at its foot).
 * - Phone and portrait tablet: the menu gets the screen and the order docks at
 *   the bottom as a summary bar — count, total, Next — that expands to show
 *   the list when tapped, so adding items never pushes the menu off screen.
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
  // Docked order list on phone / portrait tablet: closed by default so the
  // menu keeps the room. Ignored at lg, where the list is always shown.
  const [orderOpen, setOrderOpen] = useState(false);
  const hasItems = items.length > 0;

  const countLabel = `${itemCount} item${itemCount === 1 ? '' : 's'}`;

  return (
    <div className="fit-screen max-w-3xl lg:max-w-6xl mx-auto w-full flex flex-col gap-3 lg:gap-4">
      <header className="flex items-start justify-between gap-3 shrink-0">
        <div className="flex items-start gap-2 min-w-0">
          <button
            onClick={onBack}
            aria-label="Back"
            className="tap-safe w-9 h-9 shrink-0 rounded-full flex items-center justify-center hover:bg-muted"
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

      <div className="flex-1 min-h-0 flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(20rem,23rem)] lg:gap-5">
        <section aria-label="Add items" className="flex-1 min-h-0 flex flex-col">
          <MenuItemPicker menuItems={menuItems} onAdd={onAddItem} settings={settings} fill />
        </section>

        {/* The order: one card at every size. At lg it is a full-height column;
            below lg it docks under the menu and its list folds away. */}
        <section
          aria-label="Order"
          className="shrink-0 lg:min-h-0 flex flex-col rounded-2xl border border-border bg-card shadow-sm"
        >
          <div className="flex items-center justify-between gap-2 px-3 pt-3 lg:px-4 lg:pt-4">
            {/* Below lg the heading is the toggle for the list; at lg it is
                just a heading (the list is always open). */}
            <button
              type="button"
              onClick={() => { if (hasItems) { tapLight(); setOrderOpen((open) => !open); } }}
              aria-expanded={hasItems ? orderOpen : undefined}
              aria-controls="order-items"
              disabled={!hasItems}
              className="lg:pointer-events-none flex items-center gap-2 min-w-0 text-left h-8"
            >
              <h2 className="text-base font-bold">Order</h2>
              {hasItems && (
                <span className="text-xs text-muted-foreground tabular-nums">{countLabel}</span>
              )}
              {hasItems && (
                <ChevronUp
                  className={`lg:hidden w-4 h-4 text-muted-foreground transition-transform ${orderOpen ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              )}
            </button>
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

          <div
            id="order-items"
            className={`${orderOpen ? 'flex' : 'hidden'} lg:flex flex-col min-h-0 lg:flex-1 px-3 pt-2 lg:px-4`}
          >
            {hasItems ? (
              <OrderItemsList
                items={items}
                updateItemQuantity={updateItemQuantity}
                removeItem={removeItem}
                settings={settings}
                className="max-h-[38dvh] lg:max-h-none lg:flex-1 lg:min-h-0 scroll-fade-y"
              />
            ) : (
              <div className="hidden lg:flex flex-1 flex-col items-center justify-center text-center text-muted-foreground py-8">
                <ShoppingCart className="w-9 h-9 mb-2 opacity-40" />
                <p className="text-sm font-medium">No items yet</p>
                <p className="text-xs mt-0.5">Tap a menu item to add it to the bill.</p>
              </div>
            )}
          </div>

          {/* Total and the way forward: on screen at every size. */}
          <div className="flex items-center gap-3 p-3 lg:p-4 mt-auto">
            <div className="min-w-0">
              {hasItems ? (
                <>
                  <p className="text-[11px] text-muted-foreground">Total</p>
                  <p className="text-lg font-bold tabular-nums leading-tight">
                    {formatMoney(total, settings.currency)}
                  </p>
                </>
              ) : (
                <p className="text-sm text-muted-foreground lg:hidden">Tap a menu item to add it.</p>
              )}
            </div>
            {/* A role that cannot take payment still needs to see the total and
                keep adding items — it just has no way through to settlement. */}
            {onNext ? (
              <Button
                className="ml-auto h-11 px-5 rounded-xl shrink-0 whitespace-nowrap"
                disabled={!hasItems}
                onClick={() => { tapMedium(); onNext(); }}
              >
                {nextLabel} <ArrowRight className="w-4 h-4 ml-1.5" />
              </Button>
            ) : (
              hasItems && (
                <span className="ml-auto text-xs text-muted-foreground text-right max-w-[9rem]">
                  Ask a cashier to settle this bill
                </span>
              )
            )}
          </div>
        </section>
      </div>
    </div>
  );
};

export default OrderWorkspace;
