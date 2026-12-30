import { describe, it, expect, vi, afterEach } from 'vitest';
import { buildInvoicePngDataUrl, renderInvoiceCanvas } from './receiptImage';

describe('receiptImage', () => {
  afterEach(() => {
    delete globalThis.document;
  });

  it('returns null gracefully when DOM canvas is unavailable', () => {
    expect(renderInvoiceCanvas({ order: { invoice_number: 'INV-1' }, items: [], settings: {} })).toBeNull();
    expect(buildInvoicePngDataUrl({ order: { invoice_number: 'INV-1' }, items: [], settings: {} })).toBeNull();
  });

  it('renders shop header, bill lines, totals, and footer into a PNG data URL', () => {
    const texts = [];
    const ctx = {
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      font: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      measureText: (s) => ({ width: String(s).length * 10 }),
      fillText: (txt) => texts.push(String(txt)),
      fillRect: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      setLineDash: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
    };
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: () => ctx,
      toDataURL: () => 'data:image/png;base64,FAKEPNG',
    };
    globalThis.document = { createElement: () => fakeCanvas };

    const dataUrl = buildInvoicePngDataUrl({
      order: {
        invoice_number: 'INV-1172',
        order_type: 'takeaway',
        customer_name: 'Sagi',
        customer_phone: '9123580430',
        subtotal: 100,
        tax_amount: 18,
        total_amount: 118,
        payment_method: 'UPI',
      },
      items: [{ item_name: 'Chicken noodles', variant_name: 'half', quantity: 1, unit_price: 100, total_price: 100 }],
      settings: {
        shopName: 'Shawarma Spot',
        address: '  ',
        phone: '',
        email: '',
        gstNo: 'GST123',
        footerMessage: 'Come back soon!',
        customFields: { Ignored: '   ', Tag: 'Fresh' },
        currency: { symbol: '₹' },
      },
    });

    expect(dataUrl).toBe('data:image/png;base64,FAKEPNG');
    expect(fakeCanvas.width).toBe(680);
    expect(fakeCanvas.height).toBeGreaterThan(300);
    expect(texts).toContain('SHAWARMA SPOT');
    expect(texts).toContain('GSTIN: GST123');
    expect(texts).toContain('Tag: Fresh');
    expect(texts).toContain('Come back soon!');
    expect(texts.some((t) => t.startsWith('Ph:'))).toBe(false);
    expect(texts.some((t) => t.startsWith('Ignored:'))).toBe(false);
    expect(texts).toContain('INV-1172');
    expect(texts).toContain('Tax (18%)');
    expect(texts).toContain('GRAND TOTAL');
    expect(texts).toContain('Powered by Digitize');
  });
});
