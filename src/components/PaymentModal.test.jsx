import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('@/contexts/ShopSettingsContext', () => ({
  useShopSettings: () => ({
    settings: {
      currency: { name: 'INR', symbol: '₹' },
      paymentMethods: { cash: true, upi: true, card: true },
    },
  }),
}));

vi.mock('@/components/ui/dialog', () => ({
  Dialog: ({ open, children }) => (open ? <div>{children}</div> : null),
  DialogContent: ({ children }) => <div>{children}</div>,
  DialogHeader: ({ children }) => <div>{children}</div>,
  DialogTitle: ({ children }) => <h2>{children}</h2>,
}));

import PaymentModal from './PaymentModal';

describe('PaymentModal', () => {
  it('renders payment method options without crashing', () => {
    const html = renderToStaticMarkup(
      <PaymentModal
        open
        onOpenChange={() => {}}
        total={250}
        onConfirm={() => {}}
        busy={false}
      />,
    );

    expect(html).toContain('Settle order');
    expect(html).toContain('Cash');
    expect(html).toContain('UPI');
    expect(html).toContain('Split');
    expect(html).toContain('Confirm payment');
    expect(html).toContain('₹250.00');
  });

  it('selects UPI as the default payment mode and enables confirmation', () => {
    const html = renderToStaticMarkup(
      <PaymentModal open onOpenChange={() => {}} total={250} onConfirm={() => {}} busy={false} />,
    );
    expect(html).toMatch(/role="radio"[^>]*aria-checked="true"[^>]*>.*?UPI<\/span>/);
    const submit = html.match(/<button[^>]*type="submit"[^>]*>/)[0];
    expect(submit).not.toMatch(/\sdisabled(=""|\s|>)/);
  });

  it('renders nothing while closed', () => {
    const html = renderToStaticMarkup(
      <PaymentModal open={false} onOpenChange={() => {}} total={250} onConfirm={() => {}} busy={false} />,
    );
    expect(html).toBe('');
  });
});
