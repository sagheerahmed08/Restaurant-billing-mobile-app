/**
 * Computes subtotal, clamped discount, taxable base, tax, and grand total for
 * any list of order items. Shared across open order workspaces, invoice
 * editing, and persistence mutations so screens and database writes agree.
 */
export const computeOrderTotals = (items = [], { discountType = 'flat', discountValue = 0, taxRate = 0 } = {}) => {
  const subtotal = items.reduce((sum, i) => sum + Number(i.total_price || 0), 0);
  const parsedDiscount = parseFloat(discountValue) || 0;
  const discountAmount = discountType === 'percent'
    ? subtotal * (Math.max(parsedDiscount, 0) / 100)
    : Math.min(Math.max(parsedDiscount, 0), subtotal);
  const taxableAmount = Math.max(subtotal - discountAmount, 0);
  const taxAmount = taxableAmount * (taxRate || 0);
  const totalAmount = taxableAmount + taxAmount;
  return { subtotal, discountAmount, taxableAmount, taxAmount, totalAmount };
};
