import { downloadBlobFile } from './csvExport';
import {
  buildAuditWorkbookSections,
  buildSalesReportSections,
  sanitizeSpreadsheetText,
} from './exportBuilders';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const headerCell = (label) => ({
  value: label,
  fontWeight: 'bold',
  textColor: '#F8F5F0',
  backgroundColor: '#0C101B',
  alignVertical: 'center',
  height: 24,
});

const toExcelCell = (raw, colIdx, { moneyCols = [], intCols = [] }, rowIndex) => {
  const zebraBg = rowIndex % 2 === 1 ? '#F7F8FA' : undefined;
  const base = zebraBg ? { backgroundColor: zebraBg, alignVertical: 'center' } : { alignVertical: 'center' };

  if (raw === null || raw === undefined || raw === '') {
    return { ...base, type: String, value: '' };
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (moneyCols.includes(colIdx)) {
      return { ...base, type: Number, value: raw, format: '#,##0.00', align: 'right' };
    }
    if (intCols.includes(colIdx)) {
      return { ...base, type: Number, value: Math.round(raw), format: '#,##0', align: 'right' };
    }
    return { ...base, type: Number, value: raw, format: Number.isInteger(raw) ? '#,##0' : '#,##0.00' };
  }
  if (typeof raw === 'boolean') {
    return { ...base, type: Boolean, value: raw };
  }
  return { ...base, type: String, value: sanitizeSpreadsheetText(raw), format: '@' };
};

const computeColumnWidths = (headers, rows) =>
  headers.map((header, colIdx) => {
    let maxLen = String(header || '').length;
    for (let r = 0; r < rows.length && r < 250; r += 1) {
      const len = String(rows[r][colIdx] ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    return { width: Math.min(46, Math.max(11, maxLen + 3)) };
  });

const sectionsToSheetConfigs = (sections) =>
  sections.map((section) => {
    const safeRows = section.rows && section.rows.length > 0
      ? section.rows
      : [section.headers.map((_, idx) => (idx === 0 ? '(No records)' : ''))];

    return {
      // Excel sheet titles must be <= 31 characters and omit : \ / ? * [ ]
      sheet: String(section.name || 'Sheet').replace(/[:\\/?*[\]]/g, ' ').slice(0, 31),
      stickyRowsCount: 1,
      columns: computeColumnWidths(section.headers, safeRows),
      data: [
        section.headers.map(headerCell),
        ...safeRows.map((row, rIdx) =>
          row.map((cell, cIdx) => toExcelCell(cell, cIdx, section, rIdx)),
        ),
      ],
    };
  });

export const buildSalesWorkbookSheets = (params) =>
  sectionsToSheetConfigs(buildSalesReportSections(params));

export const buildAuditWorkbookSheets = (params) =>
  sectionsToSheetConfigs(buildAuditWorkbookSections(params));

export const writeWorkbookBlob = async (sheetConfigs) => {
  const { default: writeExcelFile } = await import('write-excel-file/universal-single-thread');
  return writeExcelFile(sheetConfigs, { fontFamily: 'Calibri', fontSize: 11 }).toBlob();
};

export const exportSalesWorkbookXlsx = async (params, filename) => {
  const blob = await writeWorkbookBlob(buildSalesWorkbookSheets(params));
  return downloadBlobFile(blob, filename, XLSX_MIME);
};

export const exportAuditWorkbookXlsx = async (params, filename) => {
  const blob = await writeWorkbookBlob(buildAuditWorkbookSheets(params));
  return downloadBlobFile(blob, filename, XLSX_MIME);
};
