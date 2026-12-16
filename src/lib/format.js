const formatters = new Map();

const getNumberFormatter = (locale) => {
  if (!formatters.has(locale)) {
    formatters.set(
      locale,
      new Intl.NumberFormat(locale, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    );
  }
  return formatters.get(locale);
};

/**
 * Formats monetary values using a hoisted Intl.NumberFormat per currency locale,
 * keeping rapid list renders allocation-free.
 */
export const formatMoney = (amount, currency) => {
  const symbol = typeof currency === 'string' ? currency : (currency?.symbol || '₹');
  const code = typeof currency === 'object' ? currency?.name : 'INR';
  const locale = code === 'INR' ? 'en-IN' : 'en-US';
  const numeric = Number(amount);
  const safe = Number.isFinite(numeric) ? numeric : 0;
  return `${symbol}${getNumberFormatter(locale).format(safe)}`;
};
