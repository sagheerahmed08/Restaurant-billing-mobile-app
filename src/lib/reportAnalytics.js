import { parsePaymentBreakdown } from '@/lib/paymentMethods';

const PAYMENT_LABELS = { CASH: 'Cash', UPI: 'UPI', CARD: 'Card' };
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const roundMoney = (value) => Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;

const pad2 = (n) => String(n).padStart(2, '0');

const formatHour12 = (hour) => {
  const normalized = ((hour % 24) + 24) % 24;
  const suffix = normalized >= 12 ? 'PM' : 'AM';
  const h12 = normalized % 12 === 0 ? 12 : normalized % 12;
  return `${h12}:00 ${suffix}`;
};

export const formatHourWindow = (hour) => `${formatHour12(hour)} – ${formatHour12((hour + 1) % 24)}`;

const formatShortHour = (hour) => {
  const normalized = ((hour % 24) + 24) % 24;
  if (normalized === 0) return '12a';
  if (normalized === 12) return '12p';
  return normalized > 12 ? `${normalized - 12}p` : `${normalized}a`;
};

const toLocalDateKey = (date) =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;

const formatDisplayDate = (date) =>
  `${WEEKDAY_SHORT[date.getDay()]}, ${date.getDate()} ${MONTH_SHORT[date.getMonth()]}`;

const formatRatioPair = (primary, secondary, primaryLabel, secondaryLabel) => {
  if (primary === 0 && secondary === 0) return '—';
  if (secondary === 0) return `100% ${primaryLabel}`;
  if (primary === 0) return `100% ${secondaryLabel}`;
  if (primary >= secondary) {
    return `${(primary / secondary).toFixed(1)} : 1`;
  }
  return `1 : ${(secondary / primary).toFixed(1)}`;
};

/**
 * Computes accounting-accurate Gross Sales (pre-discount menu total), Discounts,
 * Net Sales (pre-tax), Tax Collected, and Total Collected across settled orders.
 */
export const computeGrossNetSales = (orders = []) => {
  let grossRaw = 0;
  let discountsRaw = 0;
  let taxRaw = 0;
  let totalRaw = 0;

  for (const order of orders) {
    const total = Number(order.total_amount || 0);
    const tax = Number(order.tax_amount || 0);
    const discount = Number(order.discount_amount || 0);
    const storedSubtotal = Number(order.subtotal || 0);
    const gross = storedSubtotal === 0 && total > 0
      ? Math.max(0, total - tax + discount)
      : storedSubtotal;

    grossRaw += gross;
    discountsRaw += discount;
    taxRaw += tax;
    totalRaw += total;
  }

  const grossSales = roundMoney(grossRaw);
  const discounts = roundMoney(discountsRaw);
  const netSales = roundMoney(Math.max(0, grossSales - discounts));
  const taxCollected = roundMoney(taxRaw);
  const totalCollected = roundMoney(totalRaw);
  const discountRatePct = grossSales > 0 ? (discounts / grossSales) * 100 : 0;
  const effectiveTaxPct = netSales > 0 ? (taxCollected / netSales) * 100 : 0;

  return {
    grossSales,
    discounts,
    netSales,
    taxCollected,
    totalCollected,
    discountRatePct,
    effectiveTaxPct,
  };
};

/**
 * Identifies peak hour (0-23), peak day of week, best single calendar date,
 * and normalized 24-hour distribution using order settlement timestamps.
 */
export const computePeakMetrics = (orders = [], startDate = null, endDate = null) => {
  const hours = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    label: formatHourWindow(hour),
    shortLabel: formatShortHour(hour),
    count: 0,
    value: 0,
  }));

  const weekdays = WEEKDAY_NAMES.map((name, day) => ({
    day,
    name,
    shortName: WEEKDAY_SHORT[day],
    count: 0,
    value: 0,
  }));

  const datesMap = new Map();

  for (const order of orders) {
    if (!order.closed_at) continue;
    const dt = new Date(order.closed_at);
    if (Number.isNaN(dt.getTime())) continue;

    const amount = Number(order.total_amount || 0);
    const h = dt.getHours();
    hours[h].count += 1;
    hours[h].value = roundMoney(hours[h].value + amount);

    const w = dt.getDay();
    weekdays[w].count += 1;
    weekdays[w].value = roundMoney(weekdays[w].value + amount);

    const dateKey = toLocalDateKey(dt);
    const existing = datesMap.get(dateKey) || {
      dateKey,
      label: formatDisplayDate(dt),
      weekday: WEEKDAY_NAMES[w],
      count: 0,
      value: 0,
    };
    existing.count += 1;
    existing.value = roundMoney(existing.value + amount);
    datesMap.set(dateKey, existing);
  }

  const pickTop = (list) => {
    const populated = list.filter((entry) => entry.count > 0);
    if (populated.length === 0) return null;
    return populated.reduce((best, cur) => {
      if (cur.value > best.value) return cur;
      if (cur.value === best.value && cur.count > best.count) return cur;
      return best;
    });
  };

  const maxHourValue = hours.reduce((max, entry) => Math.max(max, entry.value), 0);
  const hourlyActivity = hours.map((entry) => ({
    ...entry,
    intensity: maxHourValue > 0 ? entry.value / maxHourValue : 0,
  }));

  const spanDays = startDate && endDate ? Math.round((endDate - startDate) / 86400000) : 2;
  const isMultiDay = !startDate || !endDate || spanDays > 1;

  return {
    isMultiDay,
    peakHour: pickTop(hours),
    peakWeekday: pickTop(weekdays),
    bestDate: pickTop([...datesMap.values()]),
    hourlyActivity,
    weekdays,
  };
};

/**
 * Computes Dine-In vs Takeaway split across revenue, order counts, AOV, and ratio strings.
 */
export const computeChannelRatio = (orders = []) => {
  const byType = {
    dine_in: { count: 0, value: 0, aov: 0, revenuePct: 0, countPct: 0 },
    takeaway: { count: 0, value: 0, aov: 0, revenuePct: 0, countPct: 0 },
  };

  for (const order of orders) {
    const bucket = order.order_type === 'takeaway' ? byType.takeaway : byType.dine_in;
    bucket.count += 1;
    bucket.value = roundMoney(bucket.value + Number(order.total_amount || 0));
  }

  const totalValue = roundMoney(byType.dine_in.value + byType.takeaway.value);
  const totalCount = byType.dine_in.count + byType.takeaway.count;

  for (const bucket of [byType.dine_in, byType.takeaway]) {
    bucket.aov = bucket.count > 0 ? roundMoney(bucket.value / bucket.count) : 0;
    bucket.revenuePct = totalValue > 0 ? (bucket.value / totalValue) * 100 : 0;
    bucket.countPct = totalCount > 0 ? (bucket.count / totalCount) * 100 : 0;
  }

  return {
    byType,
    totalValue,
    totalCount,
    revenueRatioText: formatRatioPair(byType.dine_in.value, byType.takeaway.value, 'Dine In', 'Take Away'),
    countRatioText: formatRatioPair(byType.dine_in.count, byType.takeaway.count, 'Dine In', 'Take Away'),
  };
};

/**
 * Aggregates collected payment amounts by tender method, reconciling cash vs digital
 * collections and change returned where tendered cash is recorded.
 */
export const computePaymentSummary = (orders = []) => {
  const grouped = new Map();
  let cashTotalRaw = 0;
  let totalRaw = 0;
  let cashChangeRaw = 0;

  for (const order of orders) {
    const amount = Number(order.total_amount || 0);
    const pb = parsePaymentBreakdown(order.payment_method, amount, order.amount_received);
    totalRaw += amount;

    if (pb.isSplit) {
      if (pb.cashAmount > 0) {
        cashTotalRaw += pb.cashAmount;
        const cashBucket = grouped.get('Cash') || { key: 'CASH', label: 'Cash', count: 0, value: 0, sharePct: 0 };
        cashBucket.count += 1;
        cashBucket.value = roundMoney(cashBucket.value + pb.cashAmount);
        grouped.set('Cash', cashBucket);
      }
      if (pb.upiAmount > 0) {
        const upiBucket = grouped.get('UPI') || { key: 'UPI', label: 'UPI', count: 0, value: 0, sharePct: 0 };
        upiBucket.count += 1;
        upiBucket.value = roundMoney(upiBucket.value + pb.upiAmount);
        grouped.set('UPI', upiBucket);
      }
    } else {
      const rawKey = order.payment_method || 'Unrecorded';
      const key = String(rawKey).toUpperCase();
      const label = PAYMENT_LABELS[key] || PAYMENT_LABELS[rawKey] || rawKey;

      if (key === 'CASH') {
        cashTotalRaw += amount;
        if (order.amount_received !== null && order.amount_received !== undefined) {
          cashChangeRaw += Math.max(0, Number(order.amount_received) - amount);
        }
      }

      const bucket = grouped.get(label) || { key, label, count: 0, value: 0, sharePct: 0 };
      bucket.count += 1;
      bucket.value = roundMoney(bucket.value + amount);
      grouped.set(label, bucket);
    }
  }

  const totalCollected = roundMoney(totalRaw);
  const cashTotal = roundMoney(cashTotalRaw);
  const digitalTotal = roundMoney(Math.max(0, totalCollected - cashTotal));
  const cashChangeReturned = roundMoney(cashChangeRaw);

  const payments = [...grouped.values()]
    .map((entry) => ({
      ...entry,
      sharePct: totalCollected > 0 ? (entry.value / totalCollected) * 100 : 0,
    }))
    .sort((a, b) => (b.value - a.value) || (b.count - a.count));

  return {
    payments,
    totalCollected,
    cashTotal,
    digitalTotal,
    cashChangeReturned,
  };
};

/**
 * Ranks menu items both by unit volume and by revenue, returning the #1
 * most-selling item and #1 highest-grossing item alongside revenue shares.
 */
export const rankSellingItems = (items = []) => {
  const grouped = new Map();
  let totalItemRevenueRaw = 0;

  for (const item of items) {
    const key = `${item.item_name}__${item.variant_name || ''}`;
    const qty = Number(item.quantity || 0);
    const val = Number(item.total_price ?? qty * Number(item.unit_price || 0) ?? 0);
    totalItemRevenueRaw += val;

    const bucket = grouped.get(key) || {
      name: item.item_name,
      variant: item.variant_name || null,
      quantity: 0,
      value: 0,
      sharePct: 0,
    };
    bucket.quantity += qty;
    bucket.value = roundMoney(bucket.value + val);
    grouped.set(key, bucket);
  }

  const totalItemRevenue = roundMoney(totalItemRevenueRaw);
  const normalized = [...grouped.values()].map((item) => ({
    ...item,
    sharePct: totalItemRevenue > 0 ? (item.value / totalItemRevenue) * 100 : 0,
  }));

  const byQty = [...normalized].sort((a, b) => (b.quantity - a.quantity) || (b.value - a.value));
  const byRevenue = [...normalized].sort((a, b) => (b.value - a.value) || (b.quantity - a.quantity));

  return {
    itemsByQty: byQty,
    itemsByRevenue: byRevenue,
    mostSellingItem: byQty[0] || null,
    topRevenueItem: byRevenue[0] || null,
    totalItemRevenue,
  };
};

/**
 * Builds the time-series points for Sales Trend chart (hourly for 1 day, daily for multi-day).
 */
export const buildSalesSeries = (orders = [], startDate = null, endDate = null) => {
  if (!startDate || !endDate) {
    const byDay = new Map();
    for (const order of orders) {
      if (!order.closed_at) continue;
      const key = toLocalDateKey(new Date(order.closed_at));
      byDay.set(key, roundMoney((byDay.get(key) || 0) + Number(order.total_amount || 0)));
    }
    return [...byDay.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => ({ label: key.slice(5), value }));
  }

  const spanDays = Math.round((endDate - startDate) / 86400000);
  if (spanDays <= 1) {
    const hours = Array.from({ length: 24 }, (_, hour) => ({ label: `${hour}`, value: 0 }));
    for (const order of orders) {
      if (!order.closed_at) continue;
      const h = new Date(order.closed_at).getHours();
      hours[h].value = roundMoney(hours[h].value + Number(order.total_amount || 0));
    }
    return hours;
  }

  const days = [];
  for (let cursor = new Date(startDate); cursor <= endDate; cursor.setDate(cursor.getDate() + 1)) {
    days.push({
      key: toLocalDateKey(cursor),
      label: `${cursor.getDate()}/${cursor.getMonth() + 1}`,
      value: 0,
    });
  }
  const index = new Map(days.map((day, i) => [day.key, i]));
  for (const order of orders) {
    if (!order.closed_at) continue;
    const i = index.get(toLocalDateKey(new Date(order.closed_at)));
    if (i !== undefined) days[i].value = roundMoney(days[i].value + Number(order.total_amount || 0));
  }
  return days;
};

/**
 * Single entry point assembling all report analytics for a date range.
 */
export const buildReportMetrics = ({ orders = [], cancelledOrders = [], items = [], newCustomers = 0, startDate = null, endDate = null }) => {
  const salesTotals = computeGrossNetSales(orders);
  const peak = computePeakMetrics(orders, startDate, endDate);
  const channels = computeChannelRatio(orders);
  const paymentSummary = computePaymentSummary(orders);
  const itemRankings = rankSellingItems(items);
  const editedOrders = orders.filter((o) => Boolean(o.updated_at));
  const cancelledTotal = roundMoney(cancelledOrders.reduce((sum, o) => sum + Number(o.total_amount || 0), 0));
  const totalOrders = orders.length;

  return {
    orders,
    cancelledOrders,
    editedOrders,
    totalSales: salesTotals.totalCollected,
    grossSales: salesTotals.grossSales,
    netSales: salesTotals.netSales,
    totalDiscounts: salesTotals.discounts,
    totalTax: salesTotals.taxCollected,
    salesBreakdown: salesTotals,
    cashTotal: paymentSummary.cashTotal,
    digitalTotal: paymentSummary.digitalTotal,
    cashChangeReturned: paymentSummary.cashChangeReturned,
    totalCollected: paymentSummary.totalCollected,
    payments: paymentSummary.payments,
    cancelledTotal,
    totalOrders,
    averageOrderValue: totalOrders > 0 ? roundMoney(salesTotals.totalCollected / totalOrders) : 0,
    newCustomers,
    byType: channels.byType,
    channelRatio: channels,
    peak,
    topItems: itemRankings.itemsByQty,
    topItemsByRevenue: itemRankings.itemsByRevenue,
    mostSellingItem: itemRankings.mostSellingItem,
    topRevenueItem: itemRankings.topRevenueItem,
    series: buildSalesSeries(orders, startDate, endDate),
  };
};
