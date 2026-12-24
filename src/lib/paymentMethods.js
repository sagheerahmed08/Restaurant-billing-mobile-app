import {
  IndianRupee, DollarSign, Euro, PoundSterling, JapaneseYen,
  Banknote, Smartphone, Columns2,
} from 'lucide-react';

const CURRENCY_ICONS = {
  INR: IndianRupee,
  USD: DollarSign,
  EUR: Euro,
  GBP: PoundSterling,
  JPY: JapaneseYen,
};

const QUICK_FILL_STEPS = {
  INR: [100, 500, 2000],
  JPY: [1000, 5000, 10000],
  USD: [10, 20, 50, 100],
  EUR: [10, 20, 50, 100],
  GBP: [10, 20, 50, 100],
};

/** Returns the Lucide currency icon matching `settings.currency`. */
export const currencyIcon = (currency) => CURRENCY_ICONS[currency?.name] || Banknote;

/** Returns sorted round quick-fill cash amounts tailored to the configured currency. */
export const cashQuickFills = (total, currency) => {
  const steps = QUICK_FILL_STEPS[currency?.name] || [10, 50, 100];
  const values = new Set([Math.ceil(total)]);
  steps.forEach((step) => {
    const rounded = Math.ceil(total / step) * step;
    if (rounded > 0) values.add(rounded);
  });
  return [...values].sort((a, b) => a - b).slice(0, 4);
};

/** Formats canonical split payment_method text saved on orders. */
export const formatSplitPaymentMethod = (cash, upi) =>
  `SPLIT (CASH ${Number(cash || 0).toFixed(2)} + UPI ${Number(upi || 0).toFixed(2)})`;

/** Parses payment_method (CASH, UPI, CARD, or SPLIT) into exact cash/upi/card portions. */
export const parsePaymentBreakdown = (rawMethod, totalAmount, amountReceived = null) => {
  const raw = String(rawMethod || 'CASH').trim();
  const upper = raw.toUpperCase();
  const total = Number(totalAmount || 0);
  if (upper.startsWith('SPLIT')) {
    const cashMatch = raw.match(/\bCASH\s+([0-9]+(?:\.[0-9]+)?)/i);
    const upiMatch = raw.match(/\bUPI\s+([0-9]+(?:\.[0-9]+)?)/i);
    if (cashMatch && upiMatch) {
      return {
        primaryMethod: 'SPLIT',
        isSplit: true,
        cashAmount: Math.round(Number(cashMatch[1]) * 100) / 100,
        upiAmount: Math.round(Number(upiMatch[1]) * 100) / 100,
        cardAmount: 0,
      };
    }
    const fallbackCash = Math.min(total, Math.max(0, Number(amountReceived || 0)));
    return {
      primaryMethod: 'SPLIT',
      isSplit: true,
      cashAmount: Math.round(fallbackCash * 100) / 100,
      upiAmount: Math.round(Math.max(0, total - fallbackCash) * 100) / 100,
      cardAmount: 0,
    };
  }
  if (upper === 'CASH') return { primaryMethod: 'CASH', isSplit: false, cashAmount: total, upiAmount: 0, cardAmount: 0 };
  if (upper === 'UPI') return { primaryMethod: 'UPI', isSplit: false, cashAmount: 0, upiAmount: total, cardAmount: 0 };
  if (upper === 'CARD') return { primaryMethod: 'CARD', isSplit: false, cashAmount: 0, upiAmount: 0, cardAmount: total };
  return { primaryMethod: upper, isSplit: false, cashAmount: 0, upiAmount: 0, cardAmount: 0 };
};

/** Returns all supported payment methods with a currency-appropriate cash icon. */
export const getPaymentMethods = (currency) => [
  { value: 'CASH', key: 'cash', label: 'Cash', description: 'Accept cash and calculate change', icon: currencyIcon(currency) },
  { value: 'UPI', key: 'upi', label: 'UPI', description: 'Accept UPI / QR payments', icon: Smartphone },
  { value: 'SPLIT', key: 'split', label: 'Split', description: 'Split payment across Cash and UPI', icon: Columns2 },
];

/**
 * Filters payment methods to those enabled in settings, always keeping
 * `includeValue` (e.g. an existing invoice's recorded method) selectable and
 * never returning an empty list.
 */
export const getEnabledPaymentMethods = (currency, enabledMap, includeValue = null) => {
  const all = getPaymentMethods(currency);
  const filtered = all.filter((m) => {
    if (includeValue && (m.value === includeValue || (m.value === 'SPLIT' && String(includeValue).toUpperCase().startsWith('SPLIT')))) {
      return true;
    }
    if (m.key === 'split') {
      return enabledMap?.split !== undefined ? enabledMap.split !== false : enabledMap?.card !== false;
    }
    return enabledMap?.[m.key] !== false;
  });
  return filtered.length > 0 ? filtered : all;
};

/** Returns the default payment method value, preferring UPI when enabled. */
export const getDefaultPaymentMethod = (enabledMethods = []) => {
  const upi = enabledMethods.find((m) => m.value === 'UPI');
  return upi ? upi.value : (enabledMethods[0]?.value || 'UPI');
};
