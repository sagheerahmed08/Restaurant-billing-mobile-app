import { describe, it, expect, vi, beforeEach } from 'vitest';

const { invokeMock } = vi.hoisted(() => ({
  invokeMock: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    functions: { invoke: invokeMock },
  },
}));

import { normalizeWhatsAppDigits, buildWhatsAppReceiptText, shareWhatsAppBill } from './whatsapp';

describe('whatsapp share helpers', () => {
  beforeEach(() => {
    invokeMock.mockReset();
  });

  it('normalizes 10-digit numbers with country code 91 and keeps explicit country codes', () => {
    expect(normalizeWhatsAppDigits('7339687386')).toBe('917339687386');
    expect(normalizeWhatsAppDigits('+91 73396-87386')).toBe('917339687386');
    expect(normalizeWhatsAppDigits('+1 415 555 0199')).toBe('14155550199');
    expect(normalizeWhatsAppDigits('')).toBe('');
  });

  it('formats a complete invoice summary for WhatsApp sharing', () => {
    const text = buildWhatsAppReceiptText({
      order: {
        invoice_number: 'INV-1153',
        order_type: 'takeaway',
        customer_name: 'Sagi',
        subtotal: 100,
        tax_amount: 18,
        total_amount: 118,
        payment_method: 'UPI',
        created_at: '2026-12-24T12:16:00Z',
      },
      items: [
        { item_name: 'Chicken noodles', variant_name: 'half', quantity: 1, total_price: 100 },
      ],
      settings: { shopName: 'Shawarma Spot', currency: { symbol: '₹' } },
    });

    expect(text).toContain('*Shawarma Spot*');
    expect(text).toContain('Bill No: INV-1153');
    expect(text).toContain('Chicken noodles (half) × 1 — ₹100.00');
    expect(text).toContain('*Grand Total: ₹118.00*');
    expect(text).toContain('_Powered by Digitize_');
  });

  it('uses Edge Function when Cloud API Phone Number ID is set, else opens wa.me link', async () => {
    invokeMock.mockResolvedValueOnce({ data: { success: true }, error: null });
    const cloudRes = await shareWhatsAppBill({
      order: { invoice_number: 'INV-1', customer_phone: '7339687386', total_amount: 100 },
      items: [],
      settings: { shopName: 'Shop', whatsappPhoneNumberId: '123456789' },
    });
    expect(cloudRes.mode).toBe('cloud');
    expect(invokeMock).toHaveBeenCalledTimes(1);

    const openSpy = vi.fn().mockReturnValue({});
    vi.stubGlobal('window', { open: openSpy, location: { href: '' } });

    const directRes = await shareWhatsAppBill({
      order: { invoice_number: 'INV-2', customer_phone: '7339687386', total_amount: 100 },
      items: [],
      settings: { shopName: 'Shop', whatsappPhoneNumberId: '' },
    });
    expect(directRes.mode).toBe('whatsapp');
    expect(openSpy).toHaveBeenCalledWith(
      expect.stringContaining('https://wa.me/917339687386?text='),
      '_blank',
      'noopener,noreferrer'
    );

    const bridgeSpy = vi.fn();
    vi.stubGlobal('window', {
      AndroidShareBridge: { openWhatsAppOrShare: bridgeSpy },
      open: openSpy,
      location: { href: '' },
    });

    const androidRes = await shareWhatsAppBill({
      order: { invoice_number: 'INV-3', customer_phone: '7339687386', total_amount: 100 },
      items: [],
      settings: { shopName: 'Shop', whatsappPhoneNumberId: '' },
    });
    expect(androidRes.mode).toBe('android-bridge');
    expect(bridgeSpy).toHaveBeenCalledWith(
      expect.stringContaining('whatsapp://send?phone=917339687386&text='),
      expect.stringContaining('Bill No: INV-3'),
      'INV-3'
    );
    vi.unstubAllGlobals();
  });
});
