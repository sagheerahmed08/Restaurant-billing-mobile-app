import { describe, it, expect } from 'vitest';
import {
  buildEscPosReceipt,
  columnsForPaper,
  formatReceiptLines,
  sanitizeThermalText,
  uint8ToBase64,
} from './escpos';

const sampleReceipt = {
  invoiceNumber: 'INV-501',
  date: '2026-12-21T08:00:00.000Z',
  orderType: 'dine_in',
  customerInfo: { name: 'Ameen', phone: '9876543210' },
  items: [
    { item_name: 'Chicken Biryani', variant_name: 'Full', unit_price: 240, quantity: 2, total_price: 480 },
    { item_name: 'Fresh Lime Soda', variant_name: null, unit_price: 60, quantity: 1, total_price: 60 },
  ],
  subtotal: 540,
  discount: 40,
  tax: 25,
  total: 525,
  paymentMethod: 'UPI',
};

const sampleShop = {
  shopName: 'DigiDine Bistro',
  address: '12 MG Road, Kochi',
  phone: '0484-123456',
  gstNo: '32ABCDE1234F1Z5',
  taxRate: 0.05,
  currency: { name: 'INR', symbol: '₹' },
};

describe('escpos thermal receipt formatter', () => {
  it('normalizes currency symbols and smart punctuation to ASCII', () => {
    expect(sanitizeThermalText('₹450.00 · “Dine In”')).toBe('Rs.450.00 - "Dine In"');
    expect(sanitizeThermalText('2 × €10')).toBe('2 x EUR 10');
  });

  it('picks 32 columns for 58mm and 48 columns for 80mm', () => {
    expect(columnsForPaper('58mm')).toBe(32);
    expect(columnsForPaper('80mm')).toBe(48);
    expect(columnsForPaper('a4')).toBe(48);
  });

  it('formats 58mm receipts within 32 columns with stacked item rows', () => {
    const lines = formatReceiptLines(sampleReceipt, sampleShop, { paperSize: '58mm' });
    const text = lines.map((l) => l.text).join('\n');

    expect(text).toContain('DIGIDINE BISTRO');
    expect(text).toContain('GSTIN: 32ABCDE1234F1Z5');
    expect(text).toContain('Invoice No: INV-501');
    expect(text).toContain('Type: Dine In');
    expect(text).toContain('Chicken Biryani (Full)');
    expect(text).toContain('2 x Rs.240.00');
    expect(text).toContain('Grand Total:');
    expect(text).toContain('Rs.525.00');

    for (const line of lines) {
      expect(line.text.length).toBeLessThanOrEqual(32);
    }
  });

  it('formats 80mm receipts as a 4-column aligned table within 48 columns and omits legacy table lines', () => {
    const lines = formatReceiptLines({ ...sampleReceipt, tableName: 'Table 1' }, sampleShop, { paperSize: '80mm' });
    const text = lines.map((l) => l.text).join('\n');

    expect(text).toContain('Item');
    expect(text).toContain('Qty');
    expect(text).toContain('Rate');
    expect(text).toContain('Total');
    expect(text).toContain('Payment Method: UPI');
    expect(text).toContain('Powered by Digitize');
    expect(text).not.toContain('Return Policy');
    expect(text).not.toContain('Table 1');

    for (const line of lines) {
      expect(line.text.length).toBeLessThanOrEqual(48);
    }
  });

  it('emits ESC/POS init, font selection, multiple copies, and partial cut bytes', () => {
    const bytes = buildEscPosReceipt(sampleReceipt, sampleShop, {
      paperSize: '80mm',
      fontScale: 'small',
      copies: 2,
    });

    // Starts with ESC @ (0x1B 0x40) then ESC M 1 (Font B for small)
    expect(bytes[0]).toBe(0x1b);
    expect(bytes[1]).toBe(0x40);
    expect(bytes[2]).toBe(0x1b);
    expect(bytes[3]).toBe(0x4d);
    expect(bytes[4]).toBe(0x01);

    // Count occurrences of partial cut command GS V 66 0 (0x1D 0x56 0x42 0x00)
    let cutCount = 0;
    for (let i = 0; i <= bytes.length - 4; i += 1) {
      if (bytes[i] === 0x1d && bytes[i + 1] === 0x56 && bytes[i + 2] === 0x42 && bytes[i + 3] === 0x00) {
        cutCount += 1;
      }
    }
    expect(cutCount).toBe(2);

    expect(uint8ToBase64(bytes)).toBe(Buffer.from(bytes).toString('base64'));
  });

  it('uses custom invoice footer message when provided and omits it when cleared', () => {
    const withCustom = formatReceiptLines(
      sampleReceipt,
      { ...sampleShop, footerMessage: 'Visit us again soon!' },
      { paperSize: '80mm' },
    ).map((l) => l.text).join('\n');
    expect(withCustom).toContain('Visit us again soon!');
    expect(withCustom).not.toContain('Thank you for dining with us!');

    const withBlank = formatReceiptLines(
      sampleReceipt,
      { ...sampleShop, footerMessage: '' },
      { paperSize: '80mm' },
    ).map((l) => l.text).join('\n');
    expect(withBlank).not.toContain('Thank you for dining with us!');
    expect(withBlank).toContain('Powered by Digitize');
  });
});
