export const AUDIT_EVENT_LABELS = {
  'auth.signed_in': { label: 'Signed in', tone: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' },
  'auth.signed_out': { label: 'Signed out', tone: 'bg-muted text-muted-foreground' },
  'auth.password_changed': { label: 'Password changed', tone: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' },
  'staff.created': { label: 'Staff created', tone: 'bg-blue-500/15 text-blue-700 dark:text-blue-300' },
  'staff.owner_updated': { label: 'Owner email updated', tone: 'bg-violet-500/15 text-violet-700 dark:text-violet-300' },
  'owner.email_changed': { label: 'Owner email updated', tone: 'bg-violet-500/15 text-violet-700 dark:text-violet-300' },
  'pos.pin_set': { label: 'POS PIN updated', tone: 'bg-blue-500/15 text-blue-700 dark:text-blue-300' },
  'pos.pin_verified': { label: 'POS unlocked', tone: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' },
  'pos.pin_failed': { label: 'PIN failed', tone: 'bg-destructive/15 text-destructive' },
  'invoice.edited': { label: 'Invoice edited', tone: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' },
  'invoice.deleted': { label: 'Invoice deleted', tone: 'bg-destructive/15 text-destructive' },
};

export const formatAuditMetadata = (meta) => {
  if (!meta || typeof meta !== 'object') return '';
  const parts = [];
  if (meta.invoice_number) parts.push(`Invoice ${meta.invoice_number}`);
  if (meta.new_total !== undefined) parts.push(`New total ${meta.new_total}`);
  if (meta.role) parts.push(`Role: ${meta.role}`);
  if (meta.attempts) parts.push(`Attempt #${meta.attempts}`);
  if (meta.new_email) parts.push(`To ${meta.new_email}`);
  if (meta.previous_email) parts.push(`From ${meta.previous_email}`);
  if (meta.device) parts.push(`Device: ${meta.device}`);
  return parts.join(' · ');
};

export const sanitizeSpreadsheetText = (raw) => {
  const str = raw === null || raw === undefined ? '' : String(raw);
  // Neutralize formula injection (=, +, -, @) when opened in Excel or Google Sheets.
  return /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
};

const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

const fmtIso = (iso) => {
  if (!iso) return '';
  const dt = new Date(iso);
  return Number.isNaN(dt.getTime()) ? String(iso) : dt.toISOString();
};

const fmtLocal = (iso) => {
  if (!iso) return '';
  const dt = new Date(iso);
  return Number.isNaN(dt.getTime()) ? String(iso) : dt.toLocaleString();
};

const eventCategory = (eventType = '') => {
  const prefix = String(eventType).split('.')[0];
  if (!prefix) return 'Other';
  if (prefix === 'pos') return 'POS PIN';
  if (prefix === 'owner') return 'Owner';
  return prefix.charAt(0).toUpperCase() + prefix.slice(1);
};

const mapOrderExceptions = ({ cancelledOrders = [], editedOrders = [] }) => {
  const list = [];
  for (const o of editedOrders) {
    list.push([
      'Edited Settled Invoice',
      o.invoice_number || o.id?.slice(0, 8) || '',
      o.status || 'paid',
      o.order_type === 'takeaway' ? 'Take Away' : 'Dine In',
      o.table_name || (o.order_type === 'takeaway' ? 'Counter' : ''),
      o.customer_name || 'Walk-in customer',
      o.customer_phone || '',
      round2(o.subtotal),
      round2(o.discount_amount),
      round2(o.tax_amount),
      round2(o.total_amount),
      fmtIso(o.closed_at || o.created_at),
      fmtIso(o.updated_at),
    ]);
  }
  for (const o of cancelledOrders) {
    list.push([
      'Closed Without Charge',
      o.invoice_number || o.id?.slice(0, 8) || '',
      o.status || 'cancelled',
      o.order_type === 'takeaway' ? 'Take Away' : 'Dine In',
      o.table_name || (o.order_type === 'takeaway' ? 'Counter' : ''),
      o.customer_name || 'Walk-in customer',
      o.customer_phone || '',
      round2(o.subtotal),
      round2(o.discount_amount),
      round2(o.tax_amount),
      round2(o.total_amount),
      fmtIso(o.closed_at || o.created_at),
      fmtIso(o.updated_at),
    ]);
  }
  return list;
};

const mapSecurityEventRows = (logs = []) =>
  logs.map((row) => [
    fmtLocal(row.created_at),
    fmtIso(row.created_at),
    eventCategory(row.event_type),
    row.event_type || '',
    AUDIT_EVENT_LABELS[row.event_type]?.label || row.event_type || '',
    row.actor_email || 'System',
    row.target_email || '',
    formatAuditMetadata(row.metadata),
    row.metadata && typeof row.metadata === 'object' ? JSON.stringify(row.metadata) : '',
  ]);

/**
 * Builds canonical multi-sheet / multi-section data for full Sales & Audit exports.
 */
export const buildSalesReportSections = ({
  shopName = 'My Restaurant',
  gstNo = '',
  rangeLabel = 'Selected Period',
  generatedAt = new Date().toISOString(),
  currencyCode = 'INR',
  orders = [],
  cancelledOrders = [],
  editedOrders = [],
  items = [],
  grossSales = 0,
  totalDiscounts = 0,
  netSales = 0,
  totalTax = 0,
  totalCollected = 0,
  totalOrders = 0,
  averageOrderValue = 0,
  cashTotal = 0,
  digitalTotal = 0,
  cashChangeReturned = 0,
  cancelledTotal = 0,
  newCustomers = 0,
  channelRatio = {},
  peak = {},
  payments = [],
  topItems = [],
  mostSellingItem = null,
  topRevenueItem = null,
  auditLogs = null,
}) => {
  const dine = channelRatio?.byType?.dine_in || { count: 0, value: 0, aov: 0, revenuePct: 0 };
  const take = channelRatio?.byType?.takeaway || { count: 0, value: 0, aov: 0, revenuePct: 0 };

  const sections = [
    {
      name: 'Summary',
      headers: ['Section', 'Metric', 'Value', 'Details'],
      moneyCols: [],
      rows: [
        ['Business', 'Restaurant Name', shopName || 'My Restaurant', gstNo ? `GSTIN: ${gstNo}` : ''],
        ['Business', 'Report Range', rangeLabel, `Generated ${fmtLocal(generatedAt)}`],
        ['Business', 'Currency', currencyCode, ''],
        ['Sales', 'Gross Sales (Pre-Discount)', round2(grossSales), 'Menu value before discounts'],
        ['Sales', 'Total Discounts', round2(totalDiscounts), ''],
        ['Sales', 'Net Sales (Pre-Tax)', round2(netSales), 'Gross sales minus discounts'],
        ['Sales', 'Tax Collected', round2(totalTax), ''],
        ['Sales', 'Total Collected (Incl. Tax)', round2(totalCollected), `${totalOrders} settled orders`],
        ['Sales', 'Average Order Value', round2(averageOrderValue), ''],
        ['Collections', 'Cash in Drawer (Net)', round2(cashTotal), cashChangeReturned > 0 ? `Change returned: ${round2(cashChangeReturned)}` : ''],
        ['Collections', 'Digital (UPI & Card)', round2(digitalTotal), ''],
        ['Channels', 'Dine-In Revenue', round2(dine.value), `${dine.count} orders · AOV ${round2(dine.aov)}`],
        ['Channels', 'Takeaway Revenue', round2(take.value), `${take.count} orders · AOV ${round2(take.aov)}`],
        ['Channels', 'Dine-In : Takeaway Ratio', channelRatio?.revenueRatioText || '—', `Orders: ${channelRatio?.countRatioText || '—'}`],
        ['Performance', 'Peak Hour', peak?.peakHour?.label || '—', peak?.peakHour ? `${peak.peakHour.count} orders · ${round2(peak.peakHour.value)}` : ''],
        ['Performance', 'Peak Day of Week', peak?.peakWeekday?.name || '—', peak?.peakWeekday ? `${peak.peakWeekday.count} orders · ${round2(peak.peakWeekday.value)}` : ''],
        ['Performance', 'Best Calendar Date', peak?.bestDate?.label || '—', peak?.bestDate ? `${peak.bestDate.count} orders · ${round2(peak.bestDate.value)}` : ''],
        ['Performance', 'Most Selling Item (Qty)', mostSellingItem ? `${mostSellingItem.name}${mostSellingItem.variant ? ` (${mostSellingItem.variant})` : ''}` : '—', mostSellingItem ? `${mostSellingItem.quantity} sold · ${round2(mostSellingItem.value)}` : ''],
        ['Performance', 'Highest Revenue Item', topRevenueItem ? `${topRevenueItem.name}${topRevenueItem.variant ? ` (${topRevenueItem.variant})` : ''}` : '—', topRevenueItem ? `${round2(topRevenueItem.value)} · ${topRevenueItem.quantity} sold` : ''],
        ['Audit', 'New Customers Added', newCustomers, 'Within report window'],
        ['Audit', 'Cancelled / Void Orders', cancelledOrders.length, `Unbilled value: ${round2(cancelledTotal)}`],
        ['Audit', 'Edited Settled Invoices', editedOrders.length, 'Post-settlement revisions'],
      ],
    },
    {
      name: 'Paid Orders',
      headers: [
        'Invoice #',
        'Created At (ISO)',
        'Settled At (ISO)',
        'Order Type',
        'Table / Counter',
        'Status',
        'Fulfillment',
        'Customer Name',
        'Customer Phone',
        'Payment Method',
        'Subtotal',
        'Discount Type',
        'Discount Value',
        'Discount Amount',
        'Tax Amount',
        'Total Paid',
        'Tendered Amount',
        'Change Returned',
        'WhatsApp Status',
        'Edited?',
        'Last Edited At (ISO)',
      ],
      moneyCols: [10, 13, 14, 15, 16, 17],
      rows: orders.map((order) => {
        const total = round2(order.total_amount);
        const isCash = String(order.payment_method || '').toUpperCase() === 'CASH';
        const hasTender = isCash && order.amount_received !== null && order.amount_received !== undefined;
        const tendered = hasTender ? round2(order.amount_received) : '';
        const change = hasTender ? round2(Math.max(0, Number(order.amount_received) - total)) : '';
        return [
          order.invoice_number || order.id?.slice(0, 8) || '',
          fmtIso(order.created_at),
          fmtIso(order.closed_at || order.created_at),
          order.order_type === 'takeaway' ? 'Take Away' : 'Dine In',
          order.table_name || (order.order_type === 'takeaway' ? 'Counter' : ''),
          order.status || 'paid',
          order.fulfillment_status || '',
          order.customer_name || 'Walk-in customer',
          order.customer_phone || '',
          order.payment_method || '',
          round2(order.subtotal),
          order.discount_type || '',
          order.discount_value ? round2(order.discount_value) : 0,
          round2(order.discount_amount),
          round2(order.tax_amount),
          total,
          tendered,
          change,
          order.whatsapp_status || '',
          order.updated_at ? 'Yes' : 'No',
          fmtIso(order.updated_at),
        ];
      }),
    },
    {
      name: 'Itemized Sales',
      headers: [
        'Invoice #',
        'Settled At (ISO)',
        'Order Type',
        'Table / Counter',
        'Item Name',
        'Variant',
        'Qty',
        'Unit Price',
        'Line Total',
      ],
      intCols: [6],
      moneyCols: [7, 8],
      rows: items.map((item) => {
        const ord = item.orders || {};
        const qty = Number(item.quantity || 0);
        const unit = round2(item.unit_price);
        const line = item.total_price !== null && item.total_price !== undefined
          ? round2(item.total_price)
          : round2(qty * unit);
        return [
          ord.invoice_number || item.order_id?.slice(0, 8) || '',
          fmtIso(ord.closed_at || item.created_at),
          ord.order_type === 'takeaway' ? 'Take Away' : 'Dine In',
          ord.table_name || (ord.order_type === 'takeaway' ? 'Counter' : ''),
          item.item_name || '',
          item.variant_name || '',
          qty,
          unit,
          line,
        ];
      }),
    },
    {
      name: 'Top Items',
      headers: ['Rank (Qty)', 'Item Name', 'Variant', 'Units Sold', 'Revenue', 'Revenue Share %'],
      intCols: [0, 3],
      moneyCols: [4, 5],
      rows: topItems.map((item, idx) => [
        idx + 1,
        item.name || '',
        item.variant || '',
        Number(item.quantity || 0),
        round2(item.value),
        round2(item.sharePct),
      ]),
    },
    {
      name: 'Payments & Channels',
      headers: ['Group', 'Method / Channel', 'Orders', 'Amount Collected', 'Share %', 'Avg Order Value'],
      intCols: [2],
      moneyCols: [3, 4, 5],
      rows: [
        ...payments.map((p) => [
          'Payment Method',
          p.label,
          Number(p.count || 0),
          round2(p.value),
          round2(p.sharePct),
          p.count > 0 ? round2(p.value / p.count) : 0,
        ]),
        [
          'Channel',
          'Dine In',
          Number(dine.count || 0),
          round2(dine.value),
          round2(dine.revenuePct),
          round2(dine.aov),
        ],
        [
          'Channel',
          'Take Away',
          Number(take.count || 0),
          round2(take.value),
          round2(take.revenuePct),
          round2(take.aov),
        ],
      ],
    },
    {
      name: 'Peak Hours & Days',
      headers: ['Dimension', 'Window / Day', 'Orders', 'Revenue'],
      intCols: [2],
      moneyCols: [3],
      rows: [
        ...(peak?.hourlyActivity || []).map((h) => ['Hour of Day', h.label, Number(h.count || 0), round2(h.value)]),
        ...(peak?.weekdays || []).map((w) => ['Day of Week', w.name, Number(w.count || 0), round2(w.value)]),
      ],
    },
    {
      name: 'Audit Exceptions',
      headers: [
        'Exception Type',
        'Invoice #',
        'Status',
        'Order Type',
        'Table / Counter',
        'Customer Name',
        'Customer Phone',
        'Subtotal',
        'Discount',
        'Tax',
        'Total',
        'Order Time (ISO)',
        'Last Edited At (ISO)',
      ],
      moneyCols: [7, 8, 9, 10],
      rows: mapOrderExceptions({ cancelledOrders, editedOrders }),
    },
  ];

  if (Array.isArray(auditLogs)) {
    sections.push({
      name: 'Security Audit Log',
      headers: [
        'Local Time',
        'ISO Timestamp',
        'Category',
        'Event Code',
        'Event Label',
        'Actor Email',
        'Target Email',
        'Summary',
        'Metadata JSON',
      ],
      rows: mapSecurityEventRows(auditLogs),
    });
  }

  return sections;
};

/**
 * Builds canonical multi-sheet / multi-section data for Security & Invoice Audit exports.
 */
export const buildAuditWorkbookSections = ({
  shopName = 'My Restaurant',
  gstNo = '',
  categoryLabel = 'All',
  generatedAt = new Date().toISOString(),
  logs = [],
  editedOrders = [],
  cancelledOrders = [],
  staffList = [],
}) => {
  const countsByType = new Map();
  for (const row of logs) {
    const key = row.event_type || 'unknown';
    countsByType.set(key, (countsByType.get(key) || 0) + 1);
  }
  const activeStaffCount = staffList.filter((s) => s.is_active).length;

  return [
    {
      name: 'Audit Summary',
      headers: ['Section', 'Metric', 'Value', 'Notes'],
      rows: [
        ['Context', 'Restaurant Name', shopName || 'My Restaurant', gstNo ? `GSTIN: ${gstNo}` : ''],
        ['Context', 'Event Filter', categoryLabel, `Exported ${fmtLocal(generatedAt)}`],
        ['Events', 'Total Security Events Exported', logs.length, ''],
        ...[...countsByType.entries()].map(([type, count]) => [
          'Event Breakdown',
          AUDIT_EVENT_LABELS[type]?.label || type,
          count,
          type,
        ]),
        ['Invoices', 'Edited Settled Invoices', editedOrders.length, 'Orders with post-settlement updated_at'],
        ['Invoices', 'Cancelled / Unbilled Orders', cancelledOrders.length, 'Orders closed without charge'],
        ['Staff Access', 'Total Staff Accounts', staffList.length, `${activeStaffCount} active · ${staffList.length - activeStaffCount} inactive`],
      ],
    },
    {
      name: 'Security Events',
      headers: [
        'Local Time',
        'ISO Timestamp',
        'Category',
        'Event Code',
        'Event Label',
        'Actor Email',
        'Target Email',
        'Summary',
        'Metadata JSON',
      ],
      rows: mapSecurityEventRows(logs),
    },
    {
      name: 'Invoice Exceptions',
      headers: [
        'Exception Type',
        'Invoice #',
        'Status',
        'Order Type',
        'Table / Counter',
        'Customer Name',
        'Customer Phone',
        'Subtotal',
        'Discount',
        'Tax',
        'Total',
        'Order Time (ISO)',
        'Last Edited At (ISO)',
      ],
      moneyCols: [7, 8, 9, 10],
      rows: mapOrderExceptions({ cancelledOrders, editedOrders }),
    },
    {
      name: 'Staff Snapshot',
      headers: [
        'Email',
        'Full Name',
        'Role',
        'Active',
        'Must Change Password',
        'POS PIN Set',
        'Failed PIN Attempts',
        'PIN Locked Until (ISO)',
        'Created At (ISO)',
      ],
      intCols: [6],
      rows: staffList.map((member) => [
        member.email || '',
        member.full_name || '',
        member.role || 'unassigned',
        member.is_active ? 'Yes' : 'No',
        member.must_change_password ? 'Yes' : 'No',
        member.has_pin ? 'Yes' : 'No',
        Number(member.pin_failed_attempts || 0),
        fmtIso(member.pin_locked_until),
        fmtIso(member.created_at),
      ]),
    },
  ];
};
