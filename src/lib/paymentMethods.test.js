import { describe, it, expect } from 'vitest';
import { DollarSign, IndianRupee } from 'lucide-react';
import { currencyIcon, cashQuickFills, getEnabledPaymentMethods } from './paymentMethods';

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
    expect(methods.map((m) => m.value)).toEqual(['CASH', 'CARD']);
  });

  it('keeps an existing invoice method selectable even if later disabled', () => {
    const methods = getEnabledPaymentMethods({ name: 'INR' }, { cash: true, upi: false, card: true }, 'UPI');
    expect(methods.map((m) => m.value)).toEqual(['CASH', 'UPI', 'CARD']);
  });

  it('falls back to all methods if all are disabled', () => {
    const methods = getEnabledPaymentMethods({ name: 'INR' }, { cash: false, upi: false, card: false });
    expect(methods.map((m) => m.value)).toEqual(['CASH', 'UPI', 'CARD']);
  });
});
