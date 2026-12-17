import { describe, it, expect } from 'vitest';
import { computeOrderTotals } from './orderTotals';

describe('computeOrderTotals', () => {
  const items = [{ total_price: 120 }, { total_price: 80 }];

  it('computes subtotal, tax, and total with no discount', () => {
    const res = computeOrderTotals(items, { discountType: 'flat', discountValue: '', taxRate: 0.05 });
    expect(res).toEqual({
      subtotal: 200,
      discountAmount: 0,
      taxableAmount: 200,
      taxAmount: 10,
      totalAmount: 210,
    });
  });

  it('applies percentage discount before tax', () => {
    const res = computeOrderTotals(items, { discountType: 'percent', discountValue: '10', taxRate: 0.05 });
    expect(res.discountAmount).toBe(20);
    expect(res.taxableAmount).toBe(180);
    expect(res.taxAmount).toBe(9);
    expect(res.totalAmount).toBe(189);
  });

  it('clamps flat discount to subtotal so total never goes negative', () => {
    const res = computeOrderTotals(items, { discountType: 'flat', discountValue: 500, taxRate: 0.05 });
    expect(res.discountAmount).toBe(200);
    expect(res.taxableAmount).toBe(0);
    expect(res.taxAmount).toBe(0);
    expect(res.totalAmount).toBe(0);
  });

  it('clamps percentage discount to 100% so discount never exceeds subtotal', () => {
    const res = computeOrderTotals(items, { discountType: 'percent', discountValue: 150, taxRate: 0.05 });
    expect(res.discountAmount).toBe(200);
    expect(res.taxableAmount).toBe(0);
    expect(res.taxAmount).toBe(0);
    expect(res.totalAmount).toBe(0);
  });

  it('avoids floating-point drift on decimal items', () => {
    const res = computeOrderTotals([{ total_price: 10.1 }, { total_price: 20.2 }], { taxRate: 0.05 });
    expect(res.subtotal).toBe(30.3);
    expect(res.taxAmount).toBe(1.52);
    expect(res.totalAmount).toBe(31.82);
  });
});
