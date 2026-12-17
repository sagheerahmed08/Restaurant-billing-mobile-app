import { describe, it, expect } from 'vitest';
import { buildOrdersCsv } from './csvExport';

describe('buildOrdersCsv', () => {
  it('formats header and settled order rows cleanly', () => {
    const csv = buildOrdersCsv([
      {
        invoice_number: 'INV-1001',
        closed_at: '2026-12-16T12:00:00Z',
        order_type: 'dine_in',
        table_name: 'Table 4',
        status: 'paid',
        payment_method: 'CASH',
        subtotal: 200,
        discount_amount: 10,
        tax_amount: 9.5,
        total_amount: 199.5,
        updated_at: null,
      },
    ]);
    const lines = csv.split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('Invoice,Date,Order Type');
    expect(lines[1]).toBe('INV-1001,2026-12-16T12:00:00Z,Dine In,Table 4,paid,CASH,200.00,10.00,9.50,199.50,No');
  });

  it('escapes commas and neutralizes formula injection', () => {
    const csv = buildOrdersCsv([
      {
        invoice_number: '=CMD()',
        table_name: 'Patio, A',
        order_type: 'takeaway',
        status: 'cancelled',
      },
    ]);
    const row = csv.split('\r\n')[1];
    expect(row.startsWith("'=CMD(),")).toBe(true);
    expect(row).toContain('"Patio, A"');
  });
});
