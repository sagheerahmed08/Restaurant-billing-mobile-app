import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { getReceiptPageStyle } from '@/lib/receiptCss';

let mockPaperSize = '80mm';
let mockFontScale = 'normal';
let mockSettings = {
  shopName: 'Shawarma Spot',
  address: '123 Fashion Street, Fashion City',
  phone: '123-456-7890',
  email: 'info@fashionhub.com',
  gstNo: 'GST123456789',
  taxRate: 0.18,
  currency: { name: 'INR', symbol: '₹' },
  customFields: {},
};

vi.mock('@/contexts/ShopSettingsContext', () => ({
  useShopSettings: () => ({
    settings: mockSettings,
  }),
}));

vi.mock('@/hooks/usePrinterSettings', () => ({
  usePrinterSettings: () => ({
    printer: {
      paperSize: mockPaperSize,
      fontScale: mockFontScale,
      copies: 1,
    },
  }),
}));

import Invoice from './Invoice';

const baseProps = {
  items: [
    { id: '1', item_name: 'Chicken Biryani', variant_name: 'Full', unit_price: 240, quantity: 2, total_price: 480 },
    { id: '2', item_name: 'Masala Dosa', variant_name: null, unit_price: 80, quantity: 1, total_price: 80 },
  ],
  customerInfo: { name: 'Test Customer', phone: '9000000000' },
  orderType: 'dine_in',
  subtotal: 560,
  discount: 0,
  tax: 100.8,
  total: 660.8,
  invoiceNumber: 'TEST-0001',
  paymentMethod: 'cash',
  date: '2026-12-21T08:30:00.000Z',
};

describe('POS Invoice template & receipt CSS', () => {
  beforeEach(() => {
    mockPaperSize = '80mm';
    mockFontScale = 'normal';
    mockSettings = {
      shopName: 'Shawarma Spot',
      address: '123 Fashion Street, Fashion City',
      phone: '123-456-7890',
      email: 'info@fashionhub.com',
      gstNo: 'GST123456789',
      taxRate: 0.18,
      currency: { name: 'INR', symbol: '₹' },
      customFields: {},
    };
  });

  it('renders an 80mm POS receipt table with aligned structure and omits legacy table rows', () => {
    const html = renderToStaticMarkup(<Invoice {...baseProps} tableName="Table 1" />);

    expect(html).toContain('pos-receipt--80mm');
    expect(html).toContain('pos-table');
    expect(html).toContain('Shawarma Spot');
    expect(html).toContain('GSTIN: GST123456789');
    expect(html).toContain('TEST-0001');
    expect(html).toContain('GRAND TOTAL');
    expect(html).toContain('₹660.80');
    expect(html).toContain('CASH');
    expect(html).toContain('Thank you for dining with us!');
    expect(html).toContain('Powered by Digitize');
    expect(html).not.toContain('Return Policy');
    expect(html).not.toContain('Table 1');
  });

  it('renders a stacked 58mm narrow thermal layout', () => {
    mockPaperSize = '58mm';
    const html = renderToStaticMarkup(<Invoice {...baseProps} />);

    expect(html).toContain('pos-receipt--58mm');
    expect(html).toContain('Item / Qty x Rate');
    expect(html).toContain('2 x ₹240.00');
    expect(html).not.toContain('pos-table');
  });

  it('generates self-contained @page rules for 58mm, 80mm, and A4', () => {
    const css58 = getReceiptPageStyle('58mm');
    expect(css58).toContain('@page { size: 58mm auto; margin: 0; }');
    expect(css58).toContain('display: flex');

    const css80 = getReceiptPageStyle('80mm');
    expect(css80).toContain('@page { size: 80mm auto; margin: 0; }');

    const cssA4 = getReceiptPageStyle('a4');
    expect(cssA4).toContain('@page { size: A4 portrait; margin: 10mm; }');
  });

  it('shows only filled restaurant settings and hides blank optional fields on invoices', () => {
    mockSettings = {
      shopName: 'Shawarma Spot',
      address: '   ',
      phone: '',
      email: '  ',
      gstNo: '',
      footerMessage: 'See you tomorrow!',
      taxRate: 0.04,
      currency: { name: 'INR', symbol: '₹' },
      customFields: { EmptyNote: '   ', Website: 'shawarmaspot.in' },
    };

    const html = renderToStaticMarkup(<Invoice {...baseProps} />);

    expect(html).toContain('Shawarma Spot');
    expect(html).toContain('Website: shawarmaspot.in');
    expect(html).toContain('See you tomorrow!');
    expect(html).not.toContain('Thank you for dining with us!');
    expect(html).not.toContain('Ph:');
    expect(html).not.toContain('GSTIN:');
    expect(html).not.toContain('EmptyNote:');
  });
});
