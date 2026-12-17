const escapeCell = (raw) => {
  const str = raw === null || raw === undefined ? '' : String(raw);
  // Neutralize spreadsheet formula injection (=, +, -, @) when opened in Excel/Sheets.
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export const buildOrdersCsv = (orders = []) => {
  const headers = [
    'Invoice',
    'Date',
    'Order Type',
    'Table / Counter',
    'Status',
    'Payment Method',
    'Subtotal',
    'Discount',
    'Tax',
    'Total',
    'Edited',
  ];

  const rows = orders.map((order) => [
    order.invoice_number || order.id?.slice(0, 8) || '',
    order.closed_at || order.created_at || '',
    order.order_type === 'takeaway' ? 'Take Away' : 'Dine In',
    order.table_name || (order.order_type === 'takeaway' ? 'Counter' : ''),
    order.status || '',
    order.payment_method || '',
    Number(order.subtotal || 0).toFixed(2),
    Number(order.discount_amount || 0).toFixed(2),
    Number(order.tax_amount || 0).toFixed(2),
    Number(order.total_amount || 0).toFixed(2),
    order.updated_at ? 'Yes' : 'No',
  ]);

  return [headers, ...rows]
    .map((row) => row.map(escapeCell).join(','))
    .join('\r\n');
};

export const downloadCsvFile = (csvContent, filename) => {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
