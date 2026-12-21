/**
 * Shared self-contained CSS for POS 58mm / 80mm thermal receipts and A4 invoices.
 *
 * Embedded directly into both `react-to-print`'s `pageStyle` (web) and Android
 * `PrintBridge.printHtml` (native APK) so receipts never lose formatting when
 * printed inside a standalone WebView where external Tailwind stylesheets don't resolve.
 */
export const POS_BASE_CSS = `
.pos-receipt {
  box-sizing: border-box;
  background: #ffffff;
  color: #000000;
  font-family: ui-monospace, 'SFMono-Regular', Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace;
  line-height: 1.32;
  letter-spacing: -0.01em;
  margin: 0 auto;
}
.pos-receipt *, .pos-receipt *::before, .pos-receipt *::after {
  box-sizing: border-box;
}
.pos-receipt p, .pos-receipt h1, .pos-receipt h2 {
  margin: 0;
}
.pos-receipt--58mm {
  width: 58mm;
  max-width: 58mm;
  padding: 2.5mm 3mm;
}
.pos-receipt--80mm {
  width: 80mm;
  max-width: 80mm;
  padding: 3mm 4mm;
}
.pos-receipt--a4 {
  width: 100%;
  max-width: 210mm;
  padding: 10mm 12mm;
}
.pos-receipt--preview {
  width: 100%;
  padding: 12px;
  border-radius: 6px;
}
.pos-receipt--preview.pos-receipt--58mm { max-width: 58mm; }
.pos-receipt--preview.pos-receipt--80mm { max-width: 80mm; }
.pos-receipt--preview.pos-receipt--a4 { max-width: 210mm; }

.pos-scale--small { font-size: 10px; }
.pos-scale--normal { font-size: 11.5px; }
.pos-scale--large { font-size: 13px; }
.pos-receipt--58mm.pos-scale--small { font-size: 9.5px; }
.pos-receipt--58mm.pos-scale--normal { font-size: 10.5px; }
.pos-receipt--58mm.pos-scale--large { font-size: 12px; }

.pos-header {
  text-align: center;
  margin-bottom: 6px;
}
.pos-shop-name {
  font-size: 1.35em;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  margin-bottom: 3px;
}
.pos-shop-line {
  font-size: 0.92em;
  line-height: 1.3;
  word-break: break-word;
}
.pos-rule {
  border: 0;
  border-top: 1px dashed #111111;
  margin: 6px 0;
  height: 0;
}
.pos-rule--strong {
  border-top: 1.5px dashed #000000;
}
.pos-pair {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
}
.pos-pair-label {
  color: #111111;
  flex-shrink: 0;
}
.pos-pair-value {
  text-align: right;
  font-variant-numeric: tabular-nums;
  word-break: break-word;
}
.pos-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 0.95em;
}
.pos-bill-no {
  font-weight: 700;
}
.pos-items-header {
  display: flex;
  justify-content: space-between;
  font-weight: 700;
  font-size: 0.9em;
  text-transform: uppercase;
  margin-bottom: 3px;
}
.pos-item-stack {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.pos-item-name {
  font-weight: 600;
  overflow-wrap: anywhere;
}
.pos-item-sub {
  display: flex;
  justify-content: space-between;
  gap: 6px;
  font-variant-numeric: tabular-nums;
  padding-left: 6px;
}
.pos-table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
}
.pos-table th {
  font-weight: 700;
  font-size: 0.92em;
  text-transform: uppercase;
  padding: 2px 0 4px 0;
  border-bottom: 1px dashed #111111;
}
.pos-table td {
  padding: 3px 0;
  vertical-align: top;
  font-variant-numeric: tabular-nums;
}
.pos-col-item { text-align: left; width: 44%; overflow-wrap: anywhere; padding-right: 4px; }
.pos-col-qty { text-align: center; width: 12%; white-space: nowrap; }
.pos-col-rate { text-align: right; width: 21%; white-space: nowrap; padding-left: 3px; }
.pos-col-total { text-align: right; width: 23%; white-space: nowrap; padding-left: 3px; font-weight: 600; }

.pos-totals {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.pos-grand-total {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  font-size: 1.22em;
  font-weight: 800;
  padding: 2px 0;
  font-variant-numeric: tabular-nums;
}
.pos-payment {
  font-size: 0.95em;
  font-weight: 600;
}
.pos-footer {
  text-align: center;
  margin-top: 8px;
  font-size: 0.9em;
}
.pos-footer-thanks {
  font-weight: 700;
  letter-spacing: 0.03em;
}
.pos-footer-brand {
  margin-top: 5px;
  font-size: 0.8em;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: #555555;
}
.pos-copy-break {
  page-break-after: always;
  break-after: page;
}
`;

export const ensurePosReceiptStyles = () => {
  if (typeof document === 'undefined') return;
  const id = 'pos-receipt-styles';
  if (document.getElementById(id)) return;
  const style = document.createElement('style');
  style.id = id;
  style.textContent = POS_BASE_CSS;
  document.head.appendChild(style);
};

export const getReceiptPageStyle = (paperSize = '80mm') => {
  const pageRule = paperSize === '58mm'
    ? '@page { size: 58mm auto; margin: 0; }'
    : paperSize === 'a4'
      ? '@page { size: A4 portrait; margin: 10mm; }'
      : '@page { size: 80mm auto; margin: 0; }';

  return `
    ${pageRule}
    @media print {
      html, body {
        margin: 0 !important;
        padding: 0 !important;
        background: #ffffff !important;
        color: #000000 !important;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #000000;
    }
    ${POS_BASE_CSS}
  `;
};
