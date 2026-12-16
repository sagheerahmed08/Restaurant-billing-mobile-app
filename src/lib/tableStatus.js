/**
 * What state a table is actually in, and what its running order comes to.
 *
 * The stored `restaurant_tables.status` column and the order data could
 * disagree, and the Tables card read one for its badge and the other for its
 * total. That produced the two contradictions staff reported: a table marked
 * "Free" showing "₹590.00 · 1 item · running", and tables marked "Occupied"
 * showing ₹0.00 with nothing to settle.
 *
 * So occupancy is derived from whether an open order exists, and the stored
 * column is consulted only for the one thing orders cannot tell us: that
 * somebody asked for the bill. Badge, colour, counts, filters and the
 * dashboard then all read the same answer.
 */

export const TABLE_STATUS = {
  FREE: 'free',
  OCCUPIED: 'occupied',
  BILL_REQUESTED: 'bill_requested',
};

/**
 * A table is occupied when it has an open order — not when a column says so.
 * Bill-requested is a staff intent layered on top of that, and is meaningless
 * without an order, so it falls back to free.
 */
export const effectiveTableStatus = (table) => {
  if (!table?.openOrder) return TABLE_STATUS.FREE;
  return table.status === TABLE_STATUS.BILL_REQUESTED
    ? TABLE_STATUS.BILL_REQUESTED
    : TABLE_STATUS.OCCUPIED;
};

/** True when the table can take a new order. */
export const isTableFree = (table) => effectiveTableStatus(table) === TABLE_STATUS.FREE;

/**
 * Items on the running order, counted as quantities: two of one dish is two
 * items, not one line.
 */
export const tableItemCount = (table) =>
  (table?.openOrder?.order_items || []).reduce((n, i) => n + (i.quantity || 0), 0);

/**
 * The running total, tax included, so the card agrees with the order screen.
 *
 * subtotal is the live figure — it is rewritten on every add, quantity change
 * and removal, whereas total_amount is only written at settlement. A discount
 * is applied at settlement too, so this is an estimate until the bill is
 * settled, and deliberately the same arithmetic the order screen uses.
 *
 * Rounded to paise here rather than at display time, so the same number is
 * compared and shown wherever this is called.
 */
export const tableRunningTotal = (table, taxRate = 0) => {
  if (!table?.openOrder) return 0;
  const subtotal = Number(table.openOrder.subtotal || 0);
  const rate = Number(taxRate) || 0;
  return Math.round(subtotal * (1 + rate) * 100) / 100;
};

/**
 * Counts for the filter pills, derived from the same rule the cards use, so a
 * pill can never claim a number the grid doesn't show. Every table lands in
 * exactly one bucket.
 */
export const countTablesByStatus = (tables = []) => {
  const counts = { all: tables.length, free: 0, occupied: 0, bill_requested: 0 };
  for (const table of tables) counts[effectiveTableStatus(table)] += 1;
  return counts;
};

/** The tables a filter should show. 'all' means every configured table. */
export const filterTables = (tables = [], filter = 'all') =>
  (filter === 'all' ? tables : tables.filter((t) => effectiveTableStatus(t) === filter));
