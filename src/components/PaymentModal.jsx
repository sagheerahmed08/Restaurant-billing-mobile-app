import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Wallet, Banknote } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { cashQuickFills, getEnabledPaymentMethods } from '@/lib/paymentMethods';

const PaymentModal = ({ open, onOpenChange, total, onConfirm, busy }) => {
  const { settings } = useShopSettings();
  const symbol = settings.currency.symbol;

  const enabledMethods = useMemo(
    () => getEnabledPaymentMethods(settings.currency, settings.paymentMethods),
    [settings.currency, settings.paymentMethods],
  );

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
          <DialogTitle className="text-xl font-bold tracking-tight">Settle Order</DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <div className="rounded-2xl border border-border bg-muted/40 p-4 text-center">
            <p className="text-xs font-medium text-muted-foreground">Amount Payable</p>
            <p className="text-3xl font-bold tabular-nums mt-0.5">{symbol}{total.toFixed(2)}</p>
          </div>

          <section className="rounded-2xl bg-card border border-border p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Wallet className="w-4 h-4 text-primary" />
              <h3 className="text-sm font-bold">Payment Method</h3>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {enabledMethods.map((option) => {
                const Icon = option.icon;
                const active = method === option.value;
                return (
                  <motion.button
                    key={option.value}
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => setMethod(option.value)}
                    aria-pressed={active}
                    className={`relative flex flex-col items-center gap-1 py-2.5 rounded-xl border transition-colors min-h-[44px] ${
                      active
                        ? 'border-primary text-primary'
                        : 'border-border text-muted-foreground'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="paymentMethodActive"
                        transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                        className="absolute inset-0 rounded-xl bg-primary/10 ring-1 ring-primary pointer-events-none"
                      />
                    )}
                    <Icon className="relative w-4 h-4" />
                    <span className="relative text-xs font-semibold">{option.label}</span>
                  </motion.button>
                );
              })}
            </div>
          </section>

          <AnimatePresence initial={false}>
            {isCash && (
              <motion.section
                key="cash-tendered"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                className="overflow-hidden"
              >
                <div className="rounded-2xl bg-card border border-border p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <Banknote className="w-4 h-4 text-primary" />
                    <h3 className="text-sm font-bold">Cash Tendered</h3>
                  </div>

                  <div>
                    <Label htmlFor="amountReceived" className="text-xs">Amount Received</Label>
                    <Input
                      id="amountReceived"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      value={received}
                      onChange={(e) => setReceived(e.target.value)}
                      placeholder={total.toFixed(2)}
                      className="mt-1 h-12 rounded-xl text-lg tabular-nums"
                      autoFocus
                    />
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    {cashQuickFills(total, settings.currency).map((value) => (
                      <motion.button
                        key={value}
                        type="button"
                        whileTap={{ scale: 0.94 }}
                        onClick={() => setReceived(String(value))}
                        className="h-10 rounded-xl border border-border text-xs font-semibold text-muted-foreground tabular-nums hover:border-primary/40 hover:text-foreground transition-colors"
                      >
                        {symbol}{value}
                      </motion.button>
                    ))}
                  </div>

                  <div className={`flex justify-between items-center rounded-xl px-4 py-3 transition-colors ${
                    short ? 'bg-destructive/10' : 'bg-muted/60'
                  }`}>
                    <span className="text-sm font-medium">{short ? 'Short by' : 'Change'}</span>
                    <span className={`text-lg font-bold tabular-nums ${short ? 'text-destructive' : ''}`}>
                      {symbol}{(short ? Math.abs(change) : Math.max(change, 0)).toFixed(2)}
                    </span>
                  </div>

                  {short && (
                    <p className="text-xs text-destructive">
                      Amount received cannot be less than the payable amount.
                    </p>
                  )}
                </div>
              </motion.section>
            )}
          </AnimatePresence>

          <Button className="w-full h-12 rounded-xl text-base" onClick={confirm} disabled={!canConfirm}>
            {busy ? 'Processing…' : 'Confirm Payment'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default PaymentModal;
