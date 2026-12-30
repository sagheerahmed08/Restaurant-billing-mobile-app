import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const mockSettings = {
  currency: { name: 'INR', symbol: '₹' },
  paymentMethods: { cash: true, upi: true, card: true },
};

vi.mock('@/contexts/ShopSettingsContext', () => ({
  useShopSettings: () => ({ settings: mockSettings }),
}));

import PaymentWorkspace from './PaymentWorkspace';

describe('PaymentWorkspace', () => {
  it('omits the duplicate Amount payable block and keeps one-tap Confirm payment visible', () => {
    const html = renderToStaticMarkup(
      <PaymentWorkspace
        title="Payment"
        subtitle="Takeaway order · 1 item"
        onBack={() => {}}
        items={[{ id: '1', item_name: 'Chicken noodles', variant_name: 'half', quantity: 1, total_price: 100 }]}
        customerName=""
        setCustomerName={() => {}}
        customerPhone=""
        setCustomerPhone={() => {}}
        discountType="flat"
        setDiscountType={() => {}}
        discountValue=""
        setDiscountValue={() => {}}
        subtotal={100}
        discountAmount={0}
        taxAmount={4}
        taxRate={0.04}
        total={104}
        settings={mockSettings}
        onConfirmPayment={() => {}}
        busy={false}
        secondaryLabel="Send to kitchen (pay later)"
        onSecondary={() => {}}
      />,
    );

    expect(html).not.toContain('Amount payable');
    expect(html).toContain('Total');
    expect(html).toContain('₹104.00');
    expect(html).toContain('Confirm payment');
    expect(html).toContain('Send to kitchen (pay later)');
    expect(html).toMatch(/role="radio"[^>]*aria-checked="true"[^>]*>.*?UPI<\/span>/);
  });
});
