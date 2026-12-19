import { describe, it, expect } from 'vitest';
import {
  buildAuditWorkbookSheets,
  buildSalesWorkbookSheets,
  writeWorkbookBlob,
} from './excelExport';

describe('excelExport workbooks', () => {
  it('builds a valid multi-sheet sales audit .xlsx workbook with all 8 sheets', async () => {
    const sheets = buildSalesWorkbookSheets({
      shopName: 'DigiDine Bistro',
      rangeLabel: '7 Days',
      orders: [
        {
          invoice_number: 'INV-5001',
          created_at: '2026-12-19T11:00:00Z',
          closed_at: '2026-12-19T11:20:00Z',
          order_type: 'takeaway',
          customer_name: 'Amina',
          payment_method: 'UPI',
          subtotal: 300,
          discount_amount: 0,
          tax_amount: 15,
          total_amount: 315,
        },
      ],
      items: [
        {
          order_id: 'ord-5001',
          item_name: 'Veg Biryani',
          quantity: 2,
          unit_price: 150,
          total_price: 300,
          orders: { invoice_number: 'INV-5001', order_type: 'takeaway', closed_at: '2026-12-19T11:20:00Z' },
        },
      ],
      topItems: [{ name: 'Veg Biryani', variant: null, quantity: 2, value: 300, sharePct: 100 }],
      payments: [{ label: 'UPI', count: 1, value: 315, sharePct: 100 }],
      grossSales: 300,
      netSales: 300,
      totalTax: 15,
      totalCollected: 315,
      totalOrders: 1,
      averageOrderValue: 315,
      auditLogs: [
        {
          event_type: 'auth.signed_in',
          actor_email: 'owner@digidine.in',
          created_at: '2026-12-19T08:00:00Z',
          metadata: {},
        },
      ],
    });

    expect(sheets.map((s) => s.sheet)).toEqual([
      'Summary',
      'Paid Orders',
      'Itemized Sales',
      'Top Items',
      'Payments & Channels',
      'Peak Hours & Days',
      'Audit Exceptions',
      'Security Audit Log',
    ]);
    sheets.forEach((s) => {
      expect(s.stickyRowsCount).toBe(1);
      expect(s.sheet.length).toBeLessThanOrEqual(31);
    });

    const blob = await writeWorkbookBlob(sheets);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    // XLSX is a ZIP archive starting with PK\x03\x04
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    expect(bytes.length).toBeGreaterThan(1000);
  });

  it('builds a valid 4-sheet audit logs .xlsx workbook', async () => {
    const sheets = buildAuditWorkbookSheets({
      shopName: 'DigiDine Bistro',
      categoryLabel: 'All',
      logs: [
        {
          event_type: 'staff.created',
          actor_email: 'owner@digidine.in',
          target_email: 'cashier@digidine.in',
          metadata: { role: 'cashier' },
          created_at: '2026-12-19T08:00:00Z',
        },
      ],
      editedOrders: [],
      cancelledOrders: [],
      staffList: [
        { email: 'owner@digidine.in', full_name: 'Owner', role: 'owner', is_active: true, has_pin: true },
      ],
    });

    expect(sheets.map((s) => s.sheet)).toEqual([
      'Audit Summary',
      'Security Events',
      'Invoice Exceptions',
      'Staff Snapshot',
    ]);

    const blob = await writeWorkbookBlob(sheets);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
  });
});
