import React, { useEffect, useMemo, useState } from 'react';
import { IndianRupee, Smartphone, CreditCard } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useShopSettings } from '@/contexts/ShopSettingsContext';

const ALL_METHODS = [
  { value: 'CASH', key: 'cash', label: 'Cash', icon: IndianRupee },
  { value: 'UPI', key: 'upi', label: 'UPI', icon: Smartphone },
  { value: 'CARD', key: 'card', label: 'Card', icon: CreditCard },
];

// Cash is usually tendered in round notes, so offer the nearest ones up from the
// total as one-tap fills instead of making the cashier type the amount.
const quickFills = (total) => {
  const steps = [100, 500, 2000];
  const values = new Set([Math.ceil(total)]);
  steps.forEach((step) => {
    const rounded = Math.ceil(total / step) * step;
    if (rounded > 0) values.add(rounded);
  });
  return [...values].sort((a, b) => a - b).slice(0, 4);
};

const PaymentModal = ({ open, onOpenChange, total, onConfirm, busy }) => {
  const { settings } = useShopSettings();
  const symbol = settings.currency.symbol;

  const enabledMethods = useMemo(() => {
    const enabled = ALL_METHODS.filter((m) => settings.paymentMethods?.[m.key] !== false);
    // Never leave the cashier with nothing to pick if every method is disabled.
    return enabled.length > 0 ? enabled : ALL_METHODS;
  }, [settings.paymentMethods]);

  const [method, setMethod] = useState(enabledMethods[0].value);
  const [received, setReceived] = useState('');

  // Reset each time the sheet opens so a previous sale never leaks in.
  useEffect(() => {
    if (open) {
      setMethod(enabledMethods[0].value);
      setReceived('');
    }
  }, [open, enabledMethods]);

  const isCash = method === 'CASH';
  const receivedAmount = received === '' ? 0 : Number(received);
  // Card and UPI are always tendered for the exact amount.
  const effectiveReceived = isCash ? receivedAmount : total;
  const change = effectiveReceived - total;
  const short = isCash && received !== '' && receivedAmount < total;
  const canConfirm = !busy && (!isCash || (received !== '' && receivedAmount >= total));

  const confirm = () => {
    if (!canConfirm) return;
    onConfirm({ paymentMethod: method, amountReceived: effectiveReceived, change: Math.max(change, 0) });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle>Settle Order</DialogTitle>
        </DialogHeader>

        <div className="space-y-5">
          <div className="rounded-2xl bg-primary/5 border border-primary/20 p-4 text-center">
            <p className="text-xs font-medium text-muted-foreground">Amount Payable</p>
            <p className="text-3xl font-bold tabular-nums mt-1">{symbol}{total.toFixed(2)}</p>
          </div>

          <div>
            <Label className="text-sm font-medium">Payment Method</Label>
            <div className="grid grid-cols-3 gap-2 mt-2">
              {enabledMethods.map((m) => {
                const Icon = m.icon;
                const active = method === m.value;
                return (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => setMethod(m.value)}
                    aria-pressed={active}
                    className={`flex flex-col items-center gap-1.5 py-3 rounded-xl border transition-colors min-h-[44px] ${
                      active
                        ? 'border-primary bg-primary/10 text-primary ring-1 ring-primary'
                        : 'border-border text-muted-foreground'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    <span className="text-xs font-semibold">{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {isCash && (
            <div className="space-y-3">
              <div>
                <Label htmlFor="amountReceived" className="text-sm font-medium">Amount Received</Label>
                <Input
                  id="amountReceived"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={received}
                  onChange={(e) => setReceived(e.target.value)}
                  placeholder={total.toFixed(2)}
                  className="mt-1 h-12 text-lg tabular-nums"
                  autoFocus
                />
              </div>

              <div className="flex gap-2">
                {quickFills(total).map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setReceived(String(value))}
                    className="flex-1 h-10 rounded-xl border border-border text-xs font-semibold text-muted-foreground active:scale-95 transition-transform"
                  >
                    {symbol}{value}
                  </button>
                ))}
              </div>

              <div className="flex justify-between items-center rounded-xl bg-muted/60 px-4 py-3">
                <span className="text-sm font-medium">Change</span>
                <span className={`text-lg font-bold tabular-nums ${short ? 'text-destructive' : ''}`}>
                  {short ? `${symbol}${Math.abs(change).toFixed(2)} short` : `${symbol}${Math.max(change, 0).toFixed(2)}`}
                </span>
              </div>

              {short && (
                <p className="text-xs text-destructive">
                  Amount received cannot be less than the payable amount.
                </p>
              )}
            </div>
          )}

          <Button className="w-full h-12" onClick={confirm} disabled={!canConfirm}>
            {busy ? 'Processing…' : 'Confirm Payment'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default PaymentModal;
