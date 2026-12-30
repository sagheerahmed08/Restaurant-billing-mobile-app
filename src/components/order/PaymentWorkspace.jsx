import React, { useId, useState } from 'react';
import { ArrowLeft, Percent, User, Wallet, ChefHat, ReceiptText, Phone, ChevronDown } from 'lucide-react';
import TabHighlight from '@/components/ui/tab-highlight';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import PaymentPanel from '@/components/order/PaymentPanel';

/**
 * The payment step for a new counter order (dine-in and takeaway).
 *
 * Bill details and taking payment sit on one page: no separate Settle Order
 * dialog. On a tablet the bill is on the left and payment on the right. Both
 * columns stretch to the same height: the bill card grows to fill its column
 * (its item list scrolls when long) with the totals on its bottom edge, level
 * with the payment buttons on the right, so there are no ragged gaps.
 * On a phone the same blocks stack in reading order.
 *
 * Staff who can't take payment (no `onConfirmPayment`) see the bill and
 * "Send to kitchen" only.
 */
const PaymentWorkspace = ({
  title,
  subtitle,
  onBack,
  items = [],
  customerName, setCustomerName,
  customerPhone, setCustomerPhone,
  discountType, setDiscountType,
  discountValue, setDiscountValue,
  subtotal, discountAmount, taxAmount, taxRate, total,
  settings,
  onConfirmPayment,
  busy,
  secondaryLabel,
  onSecondary,
}) => {
  // Show the order items list expanded by default on all viewports.
  const [billOpen, setBillOpen] = useState(true);
  // Customer & phone start collapsed and expand on tap; discount stays visible.
  const [customerOpen, setCustomerOpen] = useState(false);
  const billCount = items.reduce((sum, line) => sum + line.quantity, 0);

  const discountTabId = `discount-type-${useId()}`;
  const symbol = settings.currency.symbol;
  const money = (n) => `${symbol}${Number(n).toFixed(2)}`;

  const sendToKitchen = secondaryLabel && (
    <Button
      type="button"
      variant="outline"
      className="w-full h-11 rounded-xl text-xs sm:text-sm"
      onClick={onSecondary}
      disabled={busy}
    >
      <ChefHat className="w-4 h-4 mr-1.5 shrink-0" />
      <span className="truncate">{secondaryLabel}</span>
    </Button>
  );

  return (
    <div className="max-w-lg md:max-w-2xl lg:max-w-5xl mx-auto flex flex-col gap-3 lg:gap-4 lg:h-[calc(100dvh-env(safe-area-inset-top)-7.5rem)] lg:min-h-[30rem]">
      <header className="flex items-center gap-2 shrink-0">
        <button
          onClick={onBack}
          aria-label="Back to order"
          className="tap-safe w-9 h-9 shrink-0 rounded-full flex items-center justify-center hover:bg-muted"
        >
          <ArrowLeft className="w-4.5 h-4.5" />
        </button>
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight truncate leading-tight">{title}</h1>
          <p className="text-xs text-muted-foreground truncate">{subtitle}</p>
        </div>
      </header>

      <div className="grid gap-3 lg:gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] lg:flex-1 lg:min-h-0">
        {/* Bill: who it's for, any discount, and how the total is made up. */}
        <div className="flex flex-col gap-3 lg:gap-4 min-w-0 lg:min-h-0">
          {/* Customer and discount share one card: both are optional details
              about the bill, and one card saves height for the item list. */}
          <section className="shrink-0 rounded-2xl bg-card border border-border p-3.5 sm:p-4 space-y-2.5" aria-label="Customer and discount">
            <button
              type="button"
              onClick={() => setCustomerOpen((open) => !open)}
              aria-expanded={customerOpen}
              className="-m-1.5 p-1.5 rounded-xl flex items-center gap-2 w-[calc(100%+0.75rem)] text-left hover:bg-muted/40 transition-colors"
            >
              <User className="w-4 h-4 text-primary shrink-0" />
              <span className="text-sm font-bold">Customer &amp; Phone</span>
              {!customerOpen && (
                <span className="ml-auto text-xs text-muted-foreground truncate max-w-[10rem]">
                  {[customerName?.trim(), customerPhone?.trim()].filter(Boolean).join(' · ') || 'Optional'}
                </span>
              )}
              <ChevronDown className={`${!customerOpen ? '' : 'ml-auto'} w-4 h-4 text-muted-foreground transition-transform duration-200 shrink-0 ${customerOpen ? 'rotate-180' : ''}`} />
            </button>

            {customerOpen && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <div>
                  <Label htmlFor="customerName" className="text-xs flex items-center gap-1.5"><User className="w-3.5 h-3.5 text-primary" />Customer name <span className="text-muted-foreground font-normal">optional</span></Label>
                  <Input
                    id="customerName"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Walk-in customer"
                    className="mt-1 h-10 rounded-xl"
                  />
                </div>
                <div>
                  <Label htmlFor="customerPhone" className="text-xs flex items-center gap-1.5"><Phone className="w-3.5 h-3.5 text-primary" />Phone <span className="text-muted-foreground font-normal">for WhatsApp bill</span></Label>
                  <Input
                    id="customerPhone"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="Optional"
                    inputMode="tel"
                    className="mt-1 h-10 rounded-xl"
                  />
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-border flex items-center justify-between gap-3">
              <Label className="text-xs font-medium flex items-center gap-1.5 shrink-0">
                <Percent className="w-3.5 h-3.5 text-primary" />Discount
              </Label>
              <div className="flex items-center gap-2 flex-1 max-w-[14rem]">
                {/* Two pills rather than a select: faster to hit on a touch screen
                    and it shows both options without opening anything. */}
                <div className="flex rounded-xl border border-border overflow-hidden shrink-0">
                  {[{ value: 'flat', label: symbol }, { value: 'percent', label: '%' }].map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setDiscountType(option.value)}
                      aria-pressed={discountType === option.value}
                      className={`relative isolate w-10 h-10 text-xs font-bold transition-colors bg-card ${
                        discountType === option.value ? 'text-primary-foreground' : 'text-muted-foreground'
                      }`}
                    >
                      {discountType === option.value && (
                        <TabHighlight layoutId={discountTabId} className="bg-primary" />
                      )}
                      {option.label}
                    </button>
                  ))}
                </div>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  placeholder="0"
                  className="h-10 rounded-xl flex-1 tabular-nums"
                  aria-label="Discount amount"
                />
              </div>
            </div>
          </section>

          <section
            className={`${billOpen ? 'lg:flex-1' : ''} lg:min-h-0 flex flex-col rounded-2xl bg-card border border-border p-3.5 sm:p-4`}
            aria-label="Bill"
          >
            {/* The whole header row is the toggle: a big target, and the
                chevron says it opens. */}
            <button
              type="button"
              onClick={() => setBillOpen((open) => !open)}
              aria-expanded={billOpen}
              aria-controls="bill-lines"
              className="-m-1.5 p-1.5 mb-0.5 rounded-xl flex items-center gap-2 text-left hover:bg-muted/40 transition-colors"
            >
              <ReceiptText className="w-4 h-4 text-primary" />
              <h2 className="text-sm font-bold">Bill</h2>
              <span className="text-xs text-muted-foreground font-normal">
                {billCount} item{billCount === 1 ? '' : 's'}
              </span>
              <span className="ml-auto flex items-center gap-1 text-xs text-muted-foreground">
                {billOpen ? 'Hide items' : 'Show items'}
                <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${billOpen ? 'rotate-180' : ''}`} />
              </span>
            </button>

            {/* What's being charged for. Scrolls inside the card on a long
                order, so the totals and the payment column stay level. */}
            {billOpen && (
            <ul id="bill-lines" className="mt-1.5 bill-scroll flex-1 min-h-0 max-h-28 lg:max-h-none overflow-y-auto overscroll-contain custom-scrollbar -mx-1 px-1 divide-y divide-border/60">
              {items.map((line) => (
                <li key={line.id} className="flex items-baseline gap-3 py-1.5 text-sm">
                  <span className="w-8 shrink-0 text-muted-foreground tabular-nums">{line.quantity}×</span>
                  <span className="min-w-0 flex-1 truncate">
                    {line.item_name}
                    {line.variant_name && <span className="text-muted-foreground"> ({line.variant_name})</span>}
                  </span>
                  <span className="tabular-nums">{money(line.total_price)}</span>
                </li>
              ))}
            </ul>
            )}

            <div className={`space-y-1.5 pt-2 border-t border-border ${billOpen ? 'mt-1' : 'mt-1.5'}`}>
            <div className="flex justify-between text-xs sm:text-sm">
              <span className="text-muted-foreground">Subtotal</span>
              <span className="tabular-nums">{money(subtotal)}</span>
            </div>
            {discountAmount > 0 && (
              <div className="flex justify-between text-xs sm:text-sm text-emerald-600 dark:text-emerald-400">
                <span>Discount</span>
                <span className="tabular-nums">-{money(discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between text-xs sm:text-sm">
              <span className="text-muted-foreground">Tax ({(taxRate * 100).toFixed(0)}%)</span>
              <span className="tabular-nums">{money(taxAmount)}</span>
            </div>
            <div className="flex justify-between items-baseline pt-1.5 border-t border-border">
              <span className="font-bold">Total</span>
              <span className="text-lg font-bold tabular-nums">{money(total)}</span>
            </div>
            </div>
          </section>
        </div>

        {/* Payment: pinned beside the bill on a tablet. */}
        <aside className="min-w-0 flex flex-col lg:min-h-0">
          {onConfirmPayment ? (
            <section className="flex-1 lg:min-h-0 lg:overflow-y-auto custom-scrollbar flex flex-col gap-2.5 rounded-2xl bg-card border border-border p-3.5 sm:p-5 shadow-sm">
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-primary" />
                <h2 className="text-sm font-bold">Payment</h2>
              </div>
              <PaymentPanel
                total={total}
                onConfirm={onConfirmPayment}
                busy={busy}
                showAmount={false}
                footer={sendToKitchen}
                className="flex-1"
              />
            </section>
          ) : (
            <section className="flex-1 flex flex-col gap-3 rounded-2xl bg-card border border-border p-4 sm:p-5">
              <div className="text-center py-1">
                <p className="text-xs font-medium text-muted-foreground">Total</p>
                <p className="text-4xl font-bold tracking-tight tabular-nums mt-1">{money(total)}</p>
              </div>
              <p className="text-xs text-muted-foreground text-center">
                Your role can’t take payment. Send the order to the kitchen and a cashier will settle it.
              </p>
              <div className="mt-auto">{sendToKitchen}</div>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
};

export default PaymentWorkspace;
