import { Capacitor } from '@capacitor/core';
import {
  buildAuditWorkbookSections,
  buildSalesReportSections,
  sanitizeSpreadsheetText,
} from './exportBuilders';

const escapeCell = (raw) => {
  const safe = sanitizeSpreadsheetText(raw);
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

const formatCsvCell = (raw, colIdx, moneyCols = []) => {
  if (typeof raw === 'number' && moneyCols.includes(colIdx)) {
    return raw.toFixed(2);
  }
  return raw;
};

export const buildSectionedCsv = (sections = []) => {
  const lines = [];
  sections.forEach((section, sIdx) => {
    if (sIdx > 0) lines.push('');
    lines.push(escapeCell(`=== ${section.name.toUpperCase()} ===`));
    lines.push(section.headers.map(escapeCell).join(','));
    if (!section.rows || section.rows.length === 0) {
      lines.push(escapeCell('(No records in this section)'));
    } else {
      for (const row of section.rows) {
        lines.push(
          row
            .map((cell, idx) => escapeCell(formatCsvCell(cell, idx, section.moneyCols)))
            .join(','),
        );
      }
    }
  });
  return lines.join('\r\n');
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

export const buildFullSalesReportCsv = (params) =>
  buildSectionedCsv(buildSalesReportSections(params));

export const buildAuditLogsCsv = (params) =>
  buildSectionedCsv(buildAuditWorkbookSections(params));

export const downloadBlobFile = async (blob, filename, mimeType = blob.type) => {
  if (
    Capacitor.isNativePlatform()
    && typeof navigator !== 'undefined'
    && typeof File !== 'undefined'
    && typeof navigator.canShare === 'function'
  ) {
    try {
      const file = new File([blob], filename, { type: mimeType });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: filename });
        return;
      }
    } catch {
      // Fall back to standard download anchor if share sheet was dismissed or unsupported.
    }
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const downloadCsvFile = (csvContent, filename) => {
  // Prefix UTF-8 BOM so currency symbols like ₹ open cleanly in Excel and Google Sheets.
  const withBom = csvContent.startsWith('\uFEFF') ? csvContent : `\uFEFF${csvContent}`;
  const blob = new Blob([withBom], { type: 'text/csv;charset=utf-8;' });
  return downloadBlobFile(blob, filename, 'text/csv;charset=utf-8;');
};
