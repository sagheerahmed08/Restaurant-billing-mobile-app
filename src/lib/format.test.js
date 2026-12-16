import { describe, it, expect } from 'vitest';
import { formatMoney } from './format';

describe('formatMoney', () => {
  it('formats INR with Indian grouping and symbol', () => {
    expect(formatMoney(123456.5, { name: 'INR', symbol: '₹' })).toBe('₹1,23,456.50');
  });

  it('formats USD with standard grouping and symbol', () => {
    expect(formatMoney(1234.5, { name: 'USD', symbol: '$' })).toBe('$1,234.50');
  });

  it('handles nullish or NaN inputs safely', () => {
    expect(formatMoney(undefined, { symbol: '₹' })).toBe('₹0.00');
    expect(formatMoney(NaN, '$')).toBe('$0.00');
  });
});
