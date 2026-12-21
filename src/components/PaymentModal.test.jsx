import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { LazyMotion, domMax } from 'motion/react';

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
  it('renders payment method options without crashing under LazyMotion strict', () => {
    const html = renderToStaticMarkup(
      <LazyMotion features={domMax} strict>
        <PaymentModal
          open
          onOpenChange={() => {}}
          total={250}
          onConfirm={() => {}}
          busy={false}
        />
      </LazyMotion>,
    );

    expect(html).toContain('Settle Order');
    expect(html).toContain('Cash');
    expect(html).toContain('UPI');
    expect(html).toContain('Card');
    expect(html).toContain('Confirm Payment');
  });
});
