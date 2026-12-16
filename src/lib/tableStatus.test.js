import { describe, it, expect } from 'vitest';
import {
  TABLE_STATUS, effectiveTableStatus, isTableFree, tableItemCount,
  tableRunningTotal, countTablesByStatus, filterTables,
} from './tableStatus';

// Shapes match what useTables returns: the table row plus the open order it
// found, with order_items carrying quantities.
const freeTable = (name = 'T1') => ({ id: name, name, status: 'free', openOrder: null });
const withOrder = (name, { subtotal = 0, quantities = [], status = 'occupied' } = {}) => ({
  id: name, name, status,
  openOrder: { id: `${name}-order`, subtotal, order_items: quantities.map((q) => ({ quantity: q })) },
});

describe('effectiveTableStatus', () => {
  it('a new table with no order is free', () => {
    expect(effectiveTableStatus(freeTable())).toBe(TABLE_STATUS.FREE);
  });

  it('an order makes the table occupied', () => {
    expect(effectiveTableStatus(withOrder('T1', { subtotal: 500 }))).toBe(TABLE_STATUS.OCCUPIED);
  });

  it('reports bill_requested only while an order exists', () => {
    expect(effectiveTableStatus(withOrder('T1', { subtotal: 500, status: 'bill_requested' })))
      .toBe(TABLE_STATUS.BILL_REQUESTED);
  });

  // The two contradictions staff reported, each from the stored column and the
  // order data disagreeing.
  it('ignores a stale "occupied" column when there is no order', () => {
    const stale = { id: 'T2', name: 'T2', status: 'occupied', openOrder: null };
    expect(effectiveTableStatus(stale)).toBe(TABLE_STATUS.FREE);
    expect(isTableFree(stale)).toBe(true);
  });

  it('never shows "free" for a table that has a running order', () => {
    const contradiction = withOrder('T3', { subtotal: 500, quantities: [1], status: 'free' });
    expect(effectiveTableStatus(contradiction)).toBe(TABLE_STATUS.OCCUPIED);
    expect(isTableFree(contradiction)).toBe(false);
  });

  it('a bill request without an order falls back to free', () => {
    expect(effectiveTableStatus({ id: 'T4', status: 'bill_requested', openOrder: null }))
      .toBe(TABLE_STATUS.FREE);
  });
});

describe('tableRunningTotal', () => {
  it('is zero for a free table', () => {
    expect(tableRunningTotal(freeTable(), 0.18)).toBe(0);
  });

  it('applies the configured tax rate to the live subtotal', () => {
    expect(tableRunningTotal(withOrder('T1', { subtotal: 500 }), 0.18)).toBe(590);
  });

  it('respects a different tax rate rather than assuming one', () => {
    expect(tableRunningTotal(withOrder('T1', { subtotal: 500 }), 0.05)).toBe(525);
  });

  it('treats a missing rate as no tax', () => {
    expect(tableRunningTotal(withOrder('T1', { subtotal: 240 }))).toBe(240);
  });

  it('rounds to paise instead of leaving float dust', () => {
    // 70 * 1.18 is 82.59999999999999 in binary floating point.
    expect(tableRunningTotal(withOrder('T1', { subtotal: 70 }), 0.18)).toBe(82.6);
  });
});

describe('tableItemCount', () => {
  it('sums quantities, so two of one dish counts as two', () => {
    expect(tableItemCount(withOrder('T1', { quantities: [2, 1] }))).toBe(3);
  });

  it('is zero when the order has no lines left', () => {
    expect(tableItemCount(withOrder('T1', { quantities: [] }))).toBe(0);
  });

  it('is zero for a free table', () => {
    expect(tableItemCount(freeTable())).toBe(0);
  });
});

describe('counts and filtering', () => {
  const tables = [
    freeTable('T1'),
    withOrder('T2', { subtotal: 100, quantities: [1] }),
    withOrder('T3', { subtotal: 500, quantities: [1], status: 'bill_requested' }),
    { id: 'T4', name: 'T4', status: 'occupied', openOrder: null },   // stale column
    withOrder('T5', { subtotal: 200, quantities: [2], status: 'free' }), // stale the other way
  ];

  it('counts every table exactly once', () => {
    const c = countTablesByStatus(tables);
    expect(c.all).toBe(5);
    expect(c.free + c.occupied + c.bill_requested).toBe(c.all);
  });

  it('buckets by what the data says, not the stored column', () => {
    const c = countTablesByStatus(tables);
    expect(c.free).toBe(2);            // T1, and T4 whose column is stale
    expect(c.occupied).toBe(2);        // T2, and T5 whose column is stale
    expect(c.bill_requested).toBe(1);  // T3
  });

  it('each filter shows exactly the tables its count promised', () => {
    const c = countTablesByStatus(tables);
    expect(filterTables(tables, 'all')).toHaveLength(c.all);
    expect(filterTables(tables, 'free')).toHaveLength(c.free);
    expect(filterTables(tables, 'occupied')).toHaveLength(c.occupied);
    expect(filterTables(tables, 'bill_requested')).toHaveLength(c.bill_requested);
  });

  it('a free table never carries the previous order', () => {
    for (const table of filterTables(tables, 'free')) {
      expect(tableRunningTotal(table, 0.18)).toBe(0);
      expect(tableItemCount(table)).toBe(0);
    }
  });

  it('filtering does not mutate the underlying data', () => {
    const before = JSON.stringify(tables);
    filterTables(tables, 'occupied');
    countTablesByStatus(tables);
    expect(JSON.stringify(tables)).toBe(before);
  });

  it('handles an empty floor', () => {
    expect(countTablesByStatus([])).toEqual({ all: 0, free: 0, occupied: 0, bill_requested: 0 });
    expect(filterTables([], 'free')).toEqual([]);
  });
});

describe('the lifecycle a table goes through', () => {
  it('free -> occupied -> bill requested -> free', () => {
    let table = freeTable('T1');
    expect(effectiveTableStatus(table)).toBe(TABLE_STATUS.FREE);

    // Staff add an item: an order appears.
    table = withOrder('T1', { subtotal: 500, quantities: [1] });
    expect(effectiveTableStatus(table)).toBe(TABLE_STATUS.OCCUPIED);
    expect(tableRunningTotal(table, 0.18)).toBe(590);

    // Bill requested: still the same order and the same amount.
    table = { ...table, status: 'bill_requested' };
    expect(effectiveTableStatus(table)).toBe(TABLE_STATUS.BILL_REQUESTED);
    expect(tableRunningTotal(table, 0.18)).toBe(590);

    // Settled: the order closes, so it is no longer the table's open order.
    table = { ...table, status: 'free', openOrder: null };
    expect(effectiveTableStatus(table)).toBe(TABLE_STATUS.FREE);
    expect(tableRunningTotal(table, 0.18)).toBe(0);
  });

  it('a settled table does not stay occupied just because the column lagged', () => {
    // Payment written, table row not yet updated: the floor must read free.
    const justSettled = { id: 'T1', status: 'bill_requested', openOrder: null };
    expect(effectiveTableStatus(justSettled)).toBe(TABLE_STATUS.FREE);
  });
});
