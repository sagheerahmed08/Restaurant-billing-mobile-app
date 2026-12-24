import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const mockNavigate = vi.fn();
let queueState = {
  activeOrders: [],
  completedToday: [],
  loading: false,
  error: null,
  saving: false,
  refetch: vi.fn(),
  advance: vi.fn(),
  closeOrder: vi.fn(),
  settleOrder: vi.fn(),
};

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => ({ pathname: '/', state: null }),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: vi.fn(),
  },
}));

vi.mock('@/contexts/ShopSettingsContext', () => ({
  useShopSettings: () => ({
    settings: {
      currency: { name: 'INR', symbol: '₹' },
      paymentMethods: { cash: true, upi: true, card: true },
      taxRate: 5,
      shopName: 'Digidine',
    },
  }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    can: () => true,
  }),
}));

vi.mock('@/components/ui/use-toast', () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock('@/hooks/useMenu', () => ({
  useMenu: () => ({ menuItems: [] }),
}));

vi.mock('@/hooks/useOrders', () => ({
  useCounterOrder: () => ({ createOrder: vi.fn() }),
}));

vi.mock('@/hooks/useTakeawayQueue', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    useOrderQueue: () => queueState,
  };
});

vi.mock('@/hooks/usePrinterSettings', () => ({
  usePrinterSettings: () => ({
    printer: { autoPrint: false },
  }),
}));

vi.mock('@/lib/print', () => ({
  useAppPrint: () => vi.fn(),
}));

vi.mock('@/lib/whatsapp', () => ({
  sendWhatsAppBill: vi.fn(),
  shareWhatsAppBill: vi.fn(),
}));

vi.mock('@/lib/haptics', () => ({
  notifySuccess: vi.fn(),
}));

vi.mock('@/components/PaymentModal', () => ({
  default: () => null,
}));

vi.mock('@/components/Invoice', () => ({
  default: () => <div data-testid="invoice-mock" />,
}));

vi.mock('@/components/order/PrintableInvoiceCopies', () => ({
  default: () => null,
}));

import { nextOrderStage, nextTakeawayStage } from '@/hooks/useTakeawayQueue';
import OrderQueueView from './OrderQueueView';
import CounterOrderView from './CounterOrderView';
import SettledBill from './SettledBill';

describe('OrderQueueView & CounterOrderView', () => {
  beforeEach(() => {
    queueState = {
      activeOrders: [],
      completedToday: [],
      loading: false,
      error: null,
      saving: false,
      refetch: vi.fn(),
      advance: vi.fn(),
      closeOrder: vi.fn(),
      settleOrder: vi.fn(),
    };
  });

  it('advances fulfillment stages cleanly', () => {
    expect(nextOrderStage('pending')).toBe('preparing');
    expect(nextOrderStage('preparing')).toBe('ready');
    expect(nextOrderStage('ready')).toBeNull();
    expect(nextOrderStage()).toBeNull();
    expect(nextTakeawayStage).toBe(nextOrderStage);
  });

  it('renders empty Dine In queue copy without tables references', () => {
    const html = renderToStaticMarkup(<OrderQueueView orderType="dine_in" />);

    expect(html).toContain('Dine In');
    expect(html).toContain('In-house dining orders');
    expect(html).toContain('Nothing in the queue');
    expect(html).toContain('Start an order for seated guests.');
    expect(html).toContain('Create Dine In');
  });

  it('renders active Dine In orders with fallback label and action controls', () => {
    queueState.activeOrders = [
      {
        id: 'ord-1',
        invoice_number: 'INV-101',
        order_type: 'dine_in',
        customer_name: null,
        table_name: null,
        total_amount: 450,
        status: 'open',
        fulfillment_status: 'preparing',
        created_at: new Date().toISOString(),
        order_items: [{ count: 3 }],
      },
    ];

    const html = renderToStaticMarkup(<OrderQueueView orderType="dine_in" />);

    expect(html).toContain('INV-101');
    expect(html).toContain('Dine-in guest');
    expect(html).toContain('3 items');
    expect(html).toContain('Mark Ready');
    expect(html).toContain('Settle');
  });

  it('renders Take Away queue copy and walk-in fallback label', () => {
    queueState.activeOrders = [
      {
        id: 'ord-2',
        invoice_number: 'INV-102',
        order_type: 'takeaway',
        customer_name: null,
        table_name: null,
        total_amount: 120,
        status: 'open',
        fulfillment_status: 'pending',
        created_at: new Date().toISOString(),
        order_items: [{ count: 1 }],
      },
    ];

    const html = renderToStaticMarkup(<OrderQueueView orderType="takeaway" />);

    expect(html).toContain('Take Away');
    expect(html).toContain('Counter and pickup orders');
    expect(html).toContain('INV-102');
    expect(html).toContain('Walk-in customer');
    expect(html).toContain('1 item');
    expect(html).toContain('Start');
  });

  it('renders CounterOrderView titles for Dine In and Take Away', () => {
    const dineInHtml = renderToStaticMarkup(<CounterOrderView orderType="dine_in" />);
    expect(dineInHtml).toContain('Dine In');
    expect(dineInHtml).toContain('No items in order');

    const takeawayHtml = renderToStaticMarkup(<CounterOrderView orderType="takeaway" />);
    expect(takeawayHtml).toContain('Take Away');
    expect(takeawayHtml).toContain('No items in order');
  });

  it('labels SettledBill using order_type when table_name is null', () => {
    const dineInBill = renderToStaticMarkup(
      <SettledBill
        invoice={{
          invoice_number: 'INV-201',
          order_type: 'dine_in',
          table_name: null,
          total_amount: 450,
          payment_method: 'cash',
          items: [],
        }}
        doneLabel="Back to Dine In"
      />,
    );
    expect(dineInBill).toContain('Invoice INV-201');
    expect(dineInBill).toContain('Paid by cash · Dine In');
    expect(dineInBill).not.toContain('Take Away');
    expect(dineInBill).toContain('Back to Dine In');

    const takeawayBill = renderToStaticMarkup(
      <SettledBill
        invoice={{
          invoice_number: 'INV-202',
          order_type: 'takeaway',
          table_name: null,
          total_amount: 200,
          payment_method: 'upi',
          items: [],
        }}
        doneLabel="Back to Take Away"
      />,
    );
    expect(takeawayBill).toContain('Invoice INV-202');
    expect(takeawayBill).toContain('Paid by upi · Take Away');
    expect(takeawayBill).toContain('Back to Take Away');
  });

  it('hides legacy table_name values on Dine In queue cards and SettledBill', () => {
    queueState.activeOrders = [
      {
        id: 'ord-legacy',
        invoice_number: 'INV-301',
        order_type: 'dine_in',
        customer_name: null,
        table_name: 'Table 1',
        total_amount: 320,
        status: 'open',
        fulfillment_status: 'pending',
        created_at: new Date().toISOString(),
        order_items: [{ count: 2 }],
      },
    ];
    const queueHtml = renderToStaticMarkup(<OrderQueueView orderType="dine_in" />);
    expect(queueHtml).toContain('Dine-in guest');
    expect(queueHtml).not.toContain('Table 1');

    const legacyBillHtml = renderToStaticMarkup(
      <SettledBill
        invoice={{
          invoice_number: 'INV-302',
          order_type: 'dine_in',
          table_name: 'Table 1',
          total_amount: 320,
          payment_method: 'cash',
          items: [],
        }}
      />,
    );
    expect(legacyBillHtml).toContain('Paid by cash · Dine In');
    expect(legacyBillHtml).not.toContain('Table 1');
  });
});
