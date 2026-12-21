import { describe, it, expect } from 'vitest';
import {
  buildAuditLogsCsv,
  buildFullSalesReportCsv,
  buildOrdersCsv,
} from './csvExport';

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
    expect(lines[0]).toContain('Invoice,Date,Order Type,Status');
    expect(lines[0]).not.toContain('Table');
    expect(lines[1]).toBe('INV-1001,2026-12-16T12:00:00Z,Dine In,paid,CASH,200.00,10.00,9.50,199.50,No');
    expect(lines[1]).not.toContain('Table 4');
  });

  it('escapes commas and neutralizes formula injection', () => {
    const csv = buildOrdersCsv([
      {
        invoice_number: '=CMD()',
        payment_method: 'UPI, Split',
        order_type: 'takeaway',
        status: 'cancelled',
      },
    ]);
    const row = csv.split('\r\n')[1];
    expect(row.startsWith("'=CMD(),")).toBe(true);
    expect(row).toContain('"UPI, Split"');
  });
});

describe('buildFullSalesReportCsv', () => {
  it('includes summary, orders, itemized lines, top items, payments, peak timing, and audit log sections', () => {
    const csv = buildFullSalesReportCsv({
      shopName: 'DigiDine Bistro',
      gstNo: '29ABCDE1234F1Z5',
      rangeLabel: 'Today',
      orders: [
        {
          invoice_number: 'INV-2001',
          created_at: '2026-12-19T10:00:00Z',
          closed_at: '2026-12-19T10:15:00Z',
          order_type: 'dine_in',
          table_name: 'Table 2',
          status: 'paid',
          customer_name: '=HACK()',
          customer_phone: '9876543210',
          payment_method: 'CASH',
          subtotal: 500,
          discount_amount: 50,
          tax_amount: 22.5,
          total_amount: 472.5,
          amount_received: 500,
        },
      ],
      items: [
        {
          order_id: 'o1',
          item_name: 'Paneer Tikka',
          variant_name: 'Full',
          quantity: 2,
          unit_price: 250,
          total_price: 500,
          orders: { invoice_number: 'INV-2001', order_type: 'dine_in', table_name: 'Table 2', closed_at: '2026-12-19T10:15:00Z' },
        },
      ],
      topItems: [{ name: 'Paneer Tikka', variant: 'Full', quantity: 2, value: 500, sharePct: 100 }],
      payments: [{ label: 'Cash', count: 1, value: 472.5, sharePct: 100 }],
      grossSales: 500,
      totalDiscounts: 50,
      netSales: 450,
      totalTax: 22.5,
      totalCollected: 472.5,
      totalOrders: 1,
      averageOrderValue: 472.5,
      auditLogs: [
        {
          event_type: 'invoice.edited',
          actor_email: 'owner@restaurant.com',
          metadata: { invoice_number: 'INV-2001', new_total: 472.5 },
          created_at: '2026-12-19T10:20:00Z',
        },
      ],
    });

    expect(csv).toContain('=== SUMMARY ===');
    expect(csv).toContain('=== PAID ORDERS ===');
    expect(csv).toContain('=== ITEMIZED SALES ===');
    expect(csv).toContain('=== TOP ITEMS ===');
    expect(csv).toContain('=== PAYMENTS & CHANNELS ===');
    expect(csv).toContain('=== PEAK HOURS & DAYS ===');
    expect(csv).toContain('=== AUDIT EXCEPTIONS ===');
    expect(csv).toContain('=== SECURITY AUDIT LOG ===');
    expect(csv).toContain("'=HACK()");
    expect(csv).toContain('INV-2001');
    expect(csv).toContain('27.50'); // Change returned: 500 - 472.5
    expect(csv).not.toContain('Table 2');
    expect(csv).not.toContain('Table / Counter');
  });
});

describe('buildAuditLogsCsv', () => {
  it('exports summary, security events, invoice exceptions, and staff snapshot', () => {
    const csv = buildAuditLogsCsv({
      shopName: 'DigiDine Bistro',
      categoryLabel: 'All',
      logs: [
        {
          event_type: 'pos.pin_failed',
          actor_email: 'cashier@restaurant.com',
          metadata: { attempts: 3 },
          created_at: '2026-12-19T09:00:00Z',
        },
      ],
      editedOrders: [{ invoice_number: 'INV-1009', total_amount: 180, updated_at: '2026-12-19T09:10:00Z' }],
      cancelledOrders: [],
      staffList: [{ email: 'owner@restaurant.com', full_name: 'Owner', role: 'owner', is_active: true, has_pin: true }],
    });

    expect(csv).toContain('=== AUDIT SUMMARY ===');
    expect(csv).toContain('=== SECURITY EVENTS ===');
    expect(csv).toContain('=== INVOICE EXCEPTIONS ===');
    expect(csv).toContain('=== STAFF SNAPSHOT ===');
    expect(csv).toContain('PIN failed');
    expect(csv).toContain('Attempt #3');
    expect(csv).toContain('INV-1009');
    expect(csv).toContain('owner@restaurant.com');
  });
});
