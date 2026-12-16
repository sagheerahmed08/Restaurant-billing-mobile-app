import {
  IndianRupee, DollarSign, Euro, PoundSterling, JapaneseYen,
  Banknote, Smartphone, CreditCard,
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

/** Returns all supported payment methods with a currency-appropriate cash icon. */
export const getPaymentMethods = (currency) => [
  { value: 'CASH', key: 'cash', label: 'Cash', description: 'Accept cash and calculate change', icon: currencyIcon(currency) },
  { value: 'UPI', key: 'upi', label: 'UPI', description: 'Accept UPI / QR payments', icon: Smartphone },
  { value: 'CARD', key: 'card', label: 'Card', description: 'Accept debit and credit cards', icon: CreditCard },
];

/**
 * Filters payment methods to those enabled in settings, always keeping
 * `includeValue` (e.g. an existing invoice's recorded method) selectable and
 * never returning an empty list.
 */
export const getEnabledPaymentMethods = (currency, enabledMap, includeValue = null) => {
  const all = getPaymentMethods(currency);
  const filtered = all.filter(
    (m) => enabledMap?.[m.key] !== false || (includeValue && m.value === includeValue),
  );
  return filtered.length > 0 ? filtered : all;
};
