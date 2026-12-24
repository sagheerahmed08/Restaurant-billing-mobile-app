import { describe, it, expect } from 'vitest';
import { DollarSign, IndianRupee } from 'lucide-react';
import {
  currencyIcon,
  cashQuickFills,
  getDefaultPaymentMethod,
  getEnabledPaymentMethods,
  formatSplitPaymentMethod,
  parsePaymentBreakdown,
} from './paymentMethods';

describe('currencyIcon', () => {
  it('matches configured currency symbols', () => {
    expect(currencyIcon({ name: 'INR' })).toBe(IndianRupee);
    expect(currencyIcon({ name: 'USD' })).toBe(DollarSign);
  });
});

describe('cashQuickFills', () => {
  it('offers INR note denominations for INR', () => {
    expect(cashQuickFills(240, { name: 'INR' })).toEqual([240, 300, 500, 2000]);
  });

  it('offers smaller denominations for USD/EUR/GBP', () => {
    expect(cashQuickFills(18.5, { name: 'USD' })).toEqual([19, 20, 50, 100]);
  });
});

describe('getEnabledPaymentMethods', () => {
  it('hides disabled methods', () => {
    const methods = getEnabledPaymentMethods({ name: 'INR' }, { cash: true, upi: false, card: true });
    expect(methods.map((m) => m.value)).toEqual(['CASH', 'SPLIT']);
  });

  it('keeps an existing invoice method selectable even if later disabled', () => {
    const methods = getEnabledPaymentMethods({ name: 'INR' }, { cash: true, upi: false, card: true }, 'UPI');
    expect(methods.map((m) => m.value)).toEqual(['CASH', 'UPI', 'SPLIT']);
  });

  it('falls back to all methods if all are disabled', () => {
    const methods = getEnabledPaymentMethods({ name: 'INR' }, { cash: false, upi: false, card: false });
    expect(methods.map((m) => m.value)).toEqual(['CASH', 'UPI', 'SPLIT']);
  });

  it('formats and parses split Cash + UPI records accurately', () => {
    const formatted = formatSplitPaymentMethod(100, 100);
    expect(formatted).toBe('SPLIT (CASH 100.00 + UPI 100.00)');
    expect(parsePaymentBreakdown(formatted, 200, 100)).toEqual({
      primaryMethod: 'SPLIT',
      isSplit: true,
      cashAmount: 100,
      upiAmount: 100,
      cardAmount: 0,
    });
  });

  it('defaults to UPI when enabled and falls back cleanly when disabled', () => {
    const all = getEnabledPaymentMethods({ name: 'INR' }, { cash: true, upi: true, card: true });
    expect(getDefaultPaymentMethod(all)).toBe('UPI');

    const withoutUpi = getEnabledPaymentMethods({ name: 'INR' }, { cash: true, upi: false, card: true });
    expect(getDefaultPaymentMethod(withoutUpi)).toBe('CASH');
  });
});
