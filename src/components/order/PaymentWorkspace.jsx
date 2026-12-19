import React from 'react';
import { ArrowLeft, Percent, User } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/**
 * The payment step shared by dine-in and takeaway, matching the card language
 * used across the rest of the app. Only the header text and the optional
 * secondary action differ between the two.
 */
const PaymentWorkspace = ({
  title,
  subtitle,
  onBack,
  customerName, setCustomerName,
  customerPhone, setCustomerPhone,
  discountType, setDiscountType,
  discountValue, setDiscountValue,
  subtotal, discountAmount, taxAmount, taxRate, total,
  settings,
  onSettle,
  disabled,
  secondaryLabel,
  onSecondary,
}) => {
  const symbol = settings.currency.symbol;

  return (
    <div className="max-w-lg mx-auto space-y-4">
      <header className="flex items-start gap-2">
        <button
          onClick={onBack}
          aria-label="Back to order"
          className="tap-safe w-9 h-9 shrink-0 rounded-full flex items-center justify-center hover:bg-muted active:scale-95 transition"
        >
          <ArrowLeft className="w-4.5 h-4.5" />
        </button>
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight truncate">{title}</h1>
          <p className="text-xs text-muted-foreground truncate">{subtitle}</p>
        </div>
      </header>

      <section className="rounded-2xl bg-card border border-border p-4 space-y-3">
        <div className="flex items-center gap-2">
          <User className="w-4 h-4 text-primary" />
          <h2 className="text-sm font-bold">Customer</h2>
          <span className="text-xs text-muted-foreground font-normal">optional</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Label htmlFor="customerName" className="text-xs">Name</Label>
            <Input
              id="customerName"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Walk-in customer"
              className="mt-1 h-11 rounded-xl"
            />
          </div>
          <div>
            <Label htmlFor="customerPhone" className="text-xs">Phone</Label>
            <Input
              id="customerPhone"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="For WhatsApp bill"
              inputMode="tel"
              className="mt-1 h-11 rounded-xl"
            />
          </div>
        </div>
      </section>

      <section className="rounded-2xl bg-card border border-border p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Percent className="w-4 h-4 text-primary" />
          <h2 className="text-sm font-bold">Discount</h2>
        </div>
        <div className="flex items-center gap-2">
          {/* Two pills rather than a select: faster to hit on a touch screen
              and it shows both options without opening anything. */}
          <div className="flex rounded-xl border border-border overflow-hidden shrink-0">
            {[{ value: 'flat', label: symbol }, { value: 'percent', label: '%' }].map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setDiscountType(option.value)}
                aria-pressed={discountType === option.value}
                className={`w-11 h-11 text-sm font-bold transition-colors ${
                  discountType === option.value
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-card text-muted-foreground'
                }`}
              >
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
            className="h-11 rounded-xl flex-1 tabular-nums"
            aria-label="Discount amount"
          />
        </div>
      </section>

      <section className="rounded-2xl bg-card border border-border p-4 space-y-2">
        <div className="flex justify-between text-sm">
          <span className="text-muted-foreground">Subtotal</span>
          <span className="tabular-nums">{symbol}{Number(subtotal).toFixed(2)}</span>
        </div>
        {discountAmount > 0 && (
          <div className="flex justify-between text-sm text-emerald-600 dark:text-emerald-400">
            <span>Discount</span>
            <span className="tabular-nums">-{symbol}{Number(discountAmount).toFixed(2)}</span>
          </div>
        )}
        <div className="flex justify-between text-sm">
          <span className="text-muted-foreground">Tax ({(taxRate * 100).toFixed(0)}%)</span>
          <span className="tabular-nums">{symbol}{Number(taxAmount).toFixed(2)}</span>
        </div>
        <div className="flex justify-between items-baseline pt-2 border-t border-border">
          <span className="font-bold">Total</span>
          <span className="text-2xl font-bold tabular-nums">{symbol}{Number(total).toFixed(2)}</span>
        </div>
      </section>

      <div className="space-y-2">
        {onSettle && (
          <Button className="w-full h-12 rounded-xl text-base" onClick={onSettle} disabled={disabled}>
            Settle Order
          </Button>
        )}
        {secondaryLabel && (
          <Button
            variant="outline"
            className="w-full h-12 rounded-xl"
            onClick={onSecondary}
            disabled={disabled}
          >
            {secondaryLabel}
          </Button>
        )}
      </div>
    </div>
  );
};

export default PaymentWorkspace;
