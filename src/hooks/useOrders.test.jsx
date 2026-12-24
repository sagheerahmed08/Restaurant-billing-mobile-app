import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const { rpcMock, fromMock, toastMock, invalidateMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
  fromMock: vi.fn(),
  toastMock: vi.fn(),
  invalidateMock: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: rpcMock,
    from: fromMock,
  },
}));

vi.mock('@/components/ui/use-toast', () => ({
  useToast: () => ({ toast: toastMock }),
}));

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: invalidateMock }),
}));

import { useCounterOrder } from './useOrders';

const mountHook = (orderType = 'dine_in') => {
  let api = null;
  function Harness() {
    api = useCounterOrder(orderType);
    return null;
  }
  renderToStaticMarkup(<Harness />);
  return api;
};

describe('useCounterOrder atomic save_pos_order', () => {
  beforeEach(() => {
    rpcMock.mockReset();
    fromMock.mockReset();
    toastMock.mockReset();
    invalidateMock.mockReset();
  });

  it('creates an order via save_pos_order without sending client-trusted totals or prices', async () => {
    const serverOrder = {
      id: 'ord-1',
      invoice_number: 'INV-1201',
      total_amount: 210,
      order_items: [{ id: 'oi-1', item_name: 'Shawarma', quantity: 2, unit_price: 100, total_price: 200 }],
    };
    rpcMock.mockResolvedValueOnce({ data: serverOrder, error: null });

    const { createOrder } = mountHook('dine_in');
    const result = await createOrder({
      items: [
        {
          menu_item_id: 'menu-1',
          item_name: 'Shawarma',
          variant_name: 'Regular',
          unit_price: 1, // spoofed low price on client — not sent to RPC
          quantity: 2,
          total_price: 2,
        },
      ],
      customerName: 'Amina',
      customerPhone: '9876543210',
      discountType: 'flat',
      discountValue: 0,
      taxRate: 0.05,
      payment: { paymentMethod: 'UPI', amountReceived: null },
    });

    expect(rpcMock).toHaveBeenCalledTimes(1);
    const [fnName, params] = rpcMock.mock.calls[0];
    expect(fnName).toBe('save_pos_order');
    expect(params).toEqual({
      p_order_id: null,
      p_order_type: 'dine_in',
      p_customer_name: 'Amina',
      p_customer_phone: '9876543210',
      p_discount_type: 'flat',
      p_discount_value: 0,
      p_payment_method: 'UPI',
      p_amount_received: null,
      p_items: [
        {
          menu_item_id: 'menu-1',
          item_name: 'Shawarma',
          variant_name: 'Regular',
          quantity: 2,
        },
      ],
    });
    expect(fromMock).not.toHaveBeenCalled();
    expect(invalidateMock).toHaveBeenCalledTimes(3);
    expect(result.id).toBe('ord-1');
    expect(result.items).toEqual(serverOrder.order_items);
  });

  it('updates an open queued order via save_pos_order with p_order_id', async () => {
    const updatedOrder = {
      id: 'ord-queued',
      invoice_number: 'INV-1202',
      status: 'paid',
      total_amount: 105,
      order_items: [{ id: 'oi-2', item_name: 'Dosa', quantity: 1, unit_price: 100, total_price: 100 }],
    };
    rpcMock.mockResolvedValueOnce({ data: updatedOrder, error: null });

    const { updateQueuedOrder } = mountHook('takeaway');
    const result = await updateQueuedOrder({
      orderId: 'ord-queued',
      items: [{ menu_item_id: 'menu-2', item_name: 'Dosa', quantity: 1, unit_price: 100, total_price: 100 }],
      customerName: '',
      customerPhone: '',
      discountType: 'flat',
      discountValue: 0,
      taxRate: 0.05,
      payment: { paymentMethod: 'SPLIT (CASH 50.00 + UPI 55.00)', amountReceived: 50 },
    });

    expect(rpcMock).toHaveBeenCalledWith('save_pos_order', expect.objectContaining({
      p_order_id: 'ord-queued',
      p_order_type: 'takeaway',
      p_payment_method: 'SPLIT (CASH 50.00 + UPI 55.00)',
      p_amount_received: 50,
    }));
    expect(result.status).toBe('paid');
  });

  it('surfaces server RPC validation errors without falling back to multi-step writes', async () => {
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { code: 'P0001', message: 'Split total must match bill total' },
    });

    const { createOrder } = mountHook('takeaway');
    const result = await createOrder({
      items: [{ menu_item_id: 'menu-1', item_name: 'Item', quantity: 1, unit_price: 100, total_price: 100 }],
      discountType: 'flat',
      discountValue: 0,
      taxRate: 0.05,
      payment: { paymentMethod: 'SPLIT (CASH 10.00 + UPI 10.00)', amountReceived: 10 },
    });

    expect(result).toBeNull();
    expect(fromMock).not.toHaveBeenCalled();
    expect(toastMock).toHaveBeenCalledWith(expect.objectContaining({
      variant: 'destructive',
      description: 'Split total must match bill total',
    }));
  });
});
