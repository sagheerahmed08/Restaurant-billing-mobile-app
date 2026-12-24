import React, { useId, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Banknote } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import TabHighlight from '@/components/ui/tab-highlight';
import CountUp from '@/components/ui/count-up';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { cashQuickFills, formatSplitPaymentMethod, getDefaultPaymentMethod, getEnabledPaymentMethods } from '@/lib/paymentMethods';

/**
 * Taking payment: amount payable, method, cash tendered and change, and the
 * confirm action. Shared by the Settle Order dialog (settling queued orders)
 * and the inline payment column of a new counter order, so both settle the
 * same way.
 *
 * State lives here and starts fresh on mount; the dialog unmounts its content
 * when closed, so a previous sale never leaks into the next one.
 *
 * Cash left blank is taken as the exact amount: the placeholder already shows
 * the total, and making the cashier type it again only slowed the queue.
 */
const PaymentPanel = ({
  total,
  onConfirm,
  busy = false,
  autoFocusCash = false,
  confirmLabel = 'Confirm payment',
  footer = null,
  className = '',
}) => {
  const { settings } = useShopSettings();
  const symbol = settings.currency.symbol;
  const methodTabId = `pay-method-${useId()}`;

  const enabledMethods = useMemo(
    () => getEnabledPaymentMethods(settings.currency, settings.paymentMethods),
    [settings.currency, settings.paymentMethods],
  );

  const [method, setMethod] = useState(() => getDefaultPaymentMethod(enabledMethods));
  const [received, setReceived] = useState('');
  const [splitCash, setSplitCash] = useState('');
  const [splitUpi, setSplitUpi] = useState('');

  const isCash = method === 'CASH';
  const isSplit = method === 'SPLIT';
  const receivedAmount = received === '' ? total : Number(received);

  const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;
  const roundedTotal = round2(total);
  const splitCashNum = splitCash === '' ? 0 : round2(Number(splitCash));
  const splitUpiNum = splitUpi === '' ? 0 : round2(Number(splitUpi));
  const splitSum = round2(splitCashNum + splitUpiNum);

  let splitError = '';
  if (isSplit) {
    if (Number.isNaN(splitCashNum) || Number.isNaN(splitUpiNum) || splitCashNum < 0 || splitUpiNum < 0) {
      splitError = `Enter valid non-negative numbers for Cash and UPI.`;
    } else if (splitCashNum > roundedTotal + 0.009 || splitUpiNum > roundedTotal + 0.009) {
      splitError = `Single tender cannot exceed bill total (${symbol}${roundedTotal.toFixed(2)}).`;
    } else if (splitSum > roundedTotal + 0.01) {
      splitError = `Split total exceeds bill by ${symbol}${(splitSum - roundedTotal).toFixed(2)}.`;
    } else if (splitCashNum <= 0 || splitUpiNum <= 0) {
      splitError = splitCash === '' && splitUpi === ''
        ? `Enter Cash and UPI amounts totaling ${symbol}${roundedTotal.toFixed(2)}.`
        : `Both Cash and UPI must be greater than ${symbol}0.`;
    } else if (roundedTotal - splitSum > 0.01) {
      splitError = `Remaining ${symbol}${(roundedTotal - splitSum).toFixed(2)} to reach ${symbol}${roundedTotal.toFixed(2)}.`;
    }
  }
  const splitValid = isSplit && roundedTotal > 0 && splitCashNum > 0 && splitUpiNum > 0 && Math.abs(splitSum - roundedTotal) <= 0.01;

  // UPI is tendered for the exact amount; Split tenders Cash amount as amount_received.
  const effectiveReceived = isCash ? receivedAmount : (isSplit ? splitCashNum : total);
  const change = effectiveReceived - total;
  const short = isCash && received !== '' && receivedAmount < total;
  const canConfirm = !busy && total > 0 && (isCash ? !short : (isSplit ? splitValid : true));

  const confirm = (event) => {
    event?.preventDefault();
    if (!canConfirm) return;
    const paymentMethod = isSplit ? formatSplitPaymentMethod(splitCashNum, splitUpiNum) : method;
    onConfirm({ paymentMethod, amountReceived: effectiveReceived, change: isCash ? Math.max(change, 0) : 0 });
  };

  return (
    <form onSubmit={confirm} className={`flex flex-col gap-4 ${className}`}>
      <div className="text-center py-1">
        <p className="text-xs font-medium text-muted-foreground">Amount payable</p>
        <p className="text-4xl font-bold tracking-tight mt-1">
          <CountUp
            value={total}
            duration={0.45}
            fromZero={false}
            format={(n) => `${symbol}${n.toFixed(2)}`}
            className="tabular-nums"
          />
        </p>
      </div>

      <div role="radiogroup" aria-label="Payment method" className="grid gap-2" style={{ gridTemplateColumns: `repeat(${enabledMethods.length}, minmax(0, 1fr))` }}>
        {enabledMethods.map((option) => {
          const Icon = option.icon;
          const active = method === option.value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setMethod(option.value)}
              className={`relative isolate flex flex-col items-center justify-center gap-1 min-h-[56px] rounded-xl border transition-colors ${
                active ? 'border-transparent text-primary' : 'border-border text-muted-foreground hover:text-foreground'
              }`}
            >
              {active && (
                <TabHighlight
                  layoutId={methodTabId}
                  className="-inset-px rounded-xl border border-primary bg-primary/10 ring-1 ring-primary"
                />
              )}
              <Icon className="w-4 h-4" />
              <span className="text-xs font-semibold">{option.label}</span>
            </button>
          );
        })}
      </div>

      {!isCash && !isSplit && (() => {
        const current = enabledMethods.find((m) => m.value === method);
        const MethodIcon = current?.icon;
        // Fills the space the cash fields leave, so the actions stay put and
        // the card doesn't show an empty gap.
        return (
          <div className="flex-1 min-h-[96px] flex flex-col items-center justify-center gap-2 rounded-xl bg-muted/40 border border-dashed border-border px-4 py-4 text-center">
            {MethodIcon && <MethodIcon className="w-6 h-6 text-primary" />}
            <p className="text-sm text-muted-foreground">
              Collect <span className="font-semibold text-foreground tabular-nums">{symbol}{total.toFixed(2)}</span> by {current?.label || method}, then confirm.
            </p>
          </div>
        );
      })()}

      {isSplit && (
        <div className="space-y-3 pt-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">Split Cash + UPI</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const half = round2(roundedTotal / 2);
                  const rem = round2(Math.max(0, roundedTotal - half));
                  setSplitCash(half.toFixed(2));
                  setSplitUpi(rem.toFixed(2));
                }}
                className="px-2.5 py-1 rounded-full text-xs font-semibold bg-primary/10 text-primary hover:bg-primary/20"
              >
                50 / 50
              </button>
              {splitCashNum > 0 && splitCashNum < roundedTotal && Math.abs(splitSum - roundedTotal) > 0.01 && (
                <button
                  type="button"
                  onClick={() => setSplitUpi(round2(roundedTotal - splitCashNum).toFixed(2))}
                  className="px-2.5 py-1 rounded-full text-xs font-semibold border border-border hover:border-primary/40"
                >
                  Fill UPI {symbol}{round2(roundedTotal - splitCashNum).toFixed(2)}
                </button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <Label htmlFor="splitCash" className="text-xs">Cash ({symbol})</Label>
              <Input
                id="splitCash"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={splitCash}
                onChange={(e) => setSplitCash(e.target.value)}
                placeholder="0.00"
                className="mt-1 h-11 rounded-xl tabular-nums"
              />
            </div>
            <div>
              <Label htmlFor="splitUpi" className="text-xs">UPI ({symbol})</Label>
              <Input
                id="splitUpi"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={splitUpi}
                onChange={(e) => setSplitUpi(e.target.value)}
                placeholder="0.00"
                className="mt-1 h-11 rounded-xl tabular-nums"
              />
            </div>
          </div>
          <div
            className={`rounded-xl px-3.5 py-2.5 text-xs font-medium ${
              splitValid
                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                : splitCash === '' && splitUpi === ''
                  ? 'bg-muted/60 text-muted-foreground'
                  : 'bg-destructive/10 text-destructive'
            }`}
            aria-live="polite"
          >
            {splitValid
              ? `Matched: Cash ${symbol}${splitCashNum.toFixed(2)} + UPI ${symbol}${splitUpiNum.toFixed(2)}`
              : splitError}
          </div>
        </div>
      )}

      <AnimatePresence initial={false}>
        {isCash && (
          <motion.div
            key="cash-tendered"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="overflow-hidden"
          >
            <div className="space-y-3 pt-1">
              <div>
                <Label htmlFor="amountReceived" className="text-xs flex items-center gap-1.5">
                  <Banknote className="w-3.5 h-3.5 text-primary" /> Cash received
                </Label>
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
                  autoFocus={autoFocusCash}
                />
              </div>

              <div className="grid grid-cols-4 gap-2">
                {cashQuickFills(total, settings.currency).map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setReceived(String(value))}
                    aria-pressed={received !== '' && Number(received) === value}
                    className={`h-10 rounded-xl border text-xs font-semibold tabular-nums transition-colors ${
                      received !== '' && Number(received) === value
                        ? 'border-primary/60 text-foreground bg-primary/5'
                        : 'border-border text-muted-foreground hover:border-primary/40 hover:text-foreground'
                    }`}
                  >
                    {symbol}{value}
                  </button>
                ))}
              </div>

              <div
                className={`flex justify-between items-center rounded-xl px-4 py-3 transition-colors ${
                  short ? 'bg-destructive/10' : 'bg-muted/60'
                }`}
                aria-live="polite"
              >
                <span className="text-sm font-medium">{short ? 'Short by' : 'Change to return'}</span>
                <span className={`text-lg font-bold tabular-nums ${short ? 'text-destructive' : ''}`}>
                  {symbol}{(short ? Math.abs(change) : Math.max(change, 0)).toFixed(2)}
                </span>
              </div>

              {short && (
                <p className="text-xs text-destructive">
                  Cash received is less than the amount payable. Enter at least {symbol}{total.toFixed(2)}.
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* mt-auto: when the panel is stretched, the actions sit on its bottom edge. */}
      <div className={footer ? 'grid grid-cols-2 gap-2.5 pt-1 mt-auto' : 'space-y-2 pt-1 mt-auto'}>
        {footer}
        <Button type="submit" className="w-full h-12 rounded-xl text-base" disabled={!canConfirm}>
          {busy ? 'Processing…' : confirmLabel}
        </Button>
      </div>
    </form>
  );
};

export default PaymentPanel;
