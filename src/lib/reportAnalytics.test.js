import { describe, expect, it } from 'vitest';
import {
  buildReportMetrics,
  computeChannelRatio,
  computeGrossNetSales,
  computePaymentSummary,
  computePeakMetrics,
  rankSellingItems,
} from './reportAnalytics';

describe('computeGrossNetSales', () => {
  it('reconciles gross menu sales, discounts, net sales, tax, and total collected', () => {
    const res = computeGrossNetSales([
      { subtotal: 1000, discount_amount: 100, tax_amount: 45, total_amount: 945 },
      { subtotal: 500, discount_amount: 0, tax_amount: 25, total_amount: 525 },
    ]);

    expect(res.grossSales).toBe(1500);
    expect(res.discounts).toBe(100);
    expect(res.netSales).toBe(1400);
    expect(res.taxCollected).toBe(70);
    expect(res.totalCollected).toBe(1470);
    expect(res.discountRatePct).toBeCloseTo(6.67, 1);
  });

  it('derives gross sales safely for legacy rows with zero stored subtotal', () => {
    const res = computeGrossNetSales([
      { subtotal: 0, discount_amount: 20, tax_amount: 18, total_amount: 398 },
    ]);

    expect(res.grossSales).toBe(400);
    expect(res.netSales).toBe(380);
    expect(res.totalCollected).toBe(398);
  });
});

describe('computePeakMetrics', () => {
  it('returns nulls cleanly when there are zero settled orders', () => {
    const res = computePeakMetrics([], new Date('2026-12-19T00:00:00'), new Date('2026-12-19T23:59:59'));
    expect(res.peakHour).toBeNull();
    expect(res.peakWeekday).toBeNull();
    expect(res.bestDate).toBeNull();
    expect(res.isMultiDay).toBe(false);
    expect(res.hourlyActivity).toHaveLength(24);
  });

  it('identifies peak hour, weekday, and best date using local timestamps', () => {
    const start = new Date('2026-12-13T00:00:00');
    const end = new Date('2026-12-19T23:59:59');
    const orders = [
      { closed_at: new Date(2026, 11, 18, 13, 15).toISOString(), total_amount: 600 },
      { closed_at: new Date(2026, 11, 18, 20, 10).toISOString(), total_amount: 900 },
      { closed_at: new Date(2026, 11, 18, 20, 45).toISOString(), total_amount: 700 },
      { closed_at: new Date(2026, 11, 19, 13, 30).toISOString(), total_amount: 500 },
    ];

    const res = computePeakMetrics(orders, start, end);
    expect(res.isMultiDay).toBe(true);
    expect(res.peakHour.hour).toBe(20);
    expect(res.peakHour.count).toBe(2);
    expect(res.peakHour.value).toBe(1600);
    expect(res.peakWeekday.name).toBe('Friday');
    expect(res.peakWeekday.value).toBe(2200);
    expect(res.bestDate.value).toBe(2200);
  });
});

describe('computeChannelRatio', () => {
  it('computes dine-in vs takeaway revenue ratio, count ratio, and AOVs', () => {
    const res = computeChannelRatio([
      { order_type: 'dine_in', total_amount: 800 },
      { order_type: 'dine_in', total_amount: 400 },
      { order_type: 'takeaway', total_amount: 300 },
    ]);

    expect(res.byType.dine_in.count).toBe(2);
    expect(res.byType.dine_in.value).toBe(1200);
    expect(res.byType.dine_in.aov).toBe(600);
    expect(res.byType.takeaway.aov).toBe(300);
    expect(res.byType.dine_in.revenuePct).toBeCloseTo(80, 2);
    expect(res.byType.takeaway.revenuePct).toBeCloseTo(20, 2);
    expect(res.countRatioText).toBe('2.0 : 1');
    expect(res.revenueRatioText).toBe('4.0 : 1');
  });

  it('handles single-channel sales without dividing by zero', () => {
    const res = computeChannelRatio([{ order_type: 'takeaway', total_amount: 450 }]);
    expect(res.countRatioText).toBe('100% Take Away');
    expect(res.revenueRatioText).toBe('100% Take Away');
  });
});

describe('computePaymentSummary & rankSellingItems', () => {
  it('totals all payment methods and change returned', () => {
    const res = computePaymentSummary([
      { payment_method: 'CASH', total_amount: 320, amount_received: 500 },
      { payment_method: 'UPI', total_amount: 680 },
      { payment_method: 'CARD', total_amount: 500 },
    ]);

    expect(res.totalCollected).toBe(1500);
    expect(res.cashTotal).toBe(320);
    expect(res.digitalTotal).toBe(1180);
    expect(res.cashChangeReturned).toBe(180);
    expect(res.payments[0].label).toBe('UPI');
    expect(res.payments.reduce((s, p) => s + p.value, 0)).toBe(1500);
  });

  it('allocates split Cash + UPI orders accurately to Cash and UPI buckets', () => {
    const res = computePaymentSummary([
      { payment_method: 'SPLIT (CASH 100.00 + UPI 100.00)', total_amount: 200, amount_received: 100 },
      { payment_method: 'CASH', total_amount: 50, amount_received: 100 },
    ]);

    expect(res.totalCollected).toBe(250);
    expect(res.cashTotal).toBe(150);
    expect(res.digitalTotal).toBe(100);
    expect(res.cashChangeReturned).toBe(50);
    expect(res.payments.find((p) => p.label === 'Cash')?.value).toBe(150);
    expect(res.payments.find((p) => p.label === 'UPI')?.value).toBe(100);
  });

  it('separates top item by unit quantity vs top item by revenue', () => {
    const res = rankSellingItems([
      { item_name: 'Masala Chai', variant_name: null, quantity: 12, total_price: 360 },
      { item_name: 'Paneer Platter', variant_name: 'Full', quantity: 4, total_price: 1200 },
    ]);

    expect(res.mostSellingItem.name).toBe('Masala Chai');
    expect(res.mostSellingItem.quantity).toBe(12);
    expect(res.topRevenueItem.name).toBe('Paneer Platter');
    expect(res.topRevenueItem.value).toBe(1200);
    expect(res.topRevenueItem.sharePct).toBeCloseTo(76.92, 1);
  });

  it('builds complete metrics bundle cleanly via buildReportMetrics', () => {
    const bundle = buildReportMetrics({
      orders: [
        {
          id: '1',
          order_type: 'dine_in',
          payment_method: 'CASH',
          subtotal: 500,
          discount_amount: 0,
          tax_amount: 25,
          total_amount: 525,
          closed_at: '2026-12-19T13:00:00',
        },
      ],
      items: [{ item_name: 'Biryani', quantity: 2, total_price: 500 }],
      newCustomers: 1,
    });

    expect(bundle.totalOrders).toBe(1);
    expect(bundle.mostSellingItem.name).toBe('Biryani');
    expect(bundle.netSales).toBe(500);
    expect(bundle.grossSales).toBe(500);
  });
});
