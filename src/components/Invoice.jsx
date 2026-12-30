import React, { useEffect } from 'react';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { usePrinterSettings } from '@/hooks/usePrinterSettings';
import { ensurePosReceiptStyles } from '@/lib/receiptCss';

const formatReceiptDateTime = (rawDate) => {
  const parsed = new Date(rawDate || Date.now());
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleString([], {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

/**
 * Thermal POS receipt (`58mm` / `80mm`) and `A4` invoice template.
 *
 * Uses explicit `.pos-*` receipt layout classes backed by `POS_BASE_CSS`
 * so both on-screen previews and standalone Android PrintManager WebViews
 * render crisp aligned POS bills regardless of external Tailwind stylesheets.
 *
 * `variant` "full" includes the shop header, return policy, and closing footer;
 * "compact" omits header/footer for the inline confirmation preview.
 */
const Invoice = React.forwardRef(({
  items = [], customerInfo, tableName, subtotal = 0, discount = 0, tax = 0, total = 0,
  invoiceNumber, paymentMethod, orderType, date, variant = 'full',
}, ref) => {
  const { settings } = useShopSettings();
  const { printer } = usePrinterSettings();

  useEffect(() => {
    ensurePosReceiptStyles();
  }, []);

  const paperSize = printer.paperSize || '80mm';
  const fontScale = printer.fontScale || 'normal';
  const full = variant !== 'compact';
  const narrow = paperSize === '58mm';
  const symbol = settings.currency?.symbol || '₹';

  const shopName = String(settings.shopName || '').trim() || 'DigiDine';
  const shopAddressLines = String(settings.address || '')
    .split(',')
    .map((line) => line.trim())
    .filter(Boolean);
  const shopPhone = String(settings.phone || '').trim();
  const shopEmail = String(settings.email || '').trim();
  const shopGstNo = String(settings.gstNo || '').trim();

  const resolvedOrderType = (orderType || (tableName ? 'dine_in' : 'takeaway')) === 'takeaway'
    ? 'Take Away'
    : 'Dine In';

  const formattedDate = formatReceiptDateTime(date);
  const taxPct = (Number(settings.taxRate || 0) * 100).toFixed(0);
  const customEntries = Object.entries(settings.customFields || {})
    .map(([k, v]) => [String(k || '').trim(), String(v ?? '').trim()])
    .filter(([k, v]) => Boolean(k && v && !k.startsWith('__')));
  const footerMessage = settings.footerMessage === undefined
    ? 'Thank you for dining with us!'
    : String(settings.footerMessage || '').trim();

  const containerClass = [
    'pos-receipt',
    `pos-receipt--${paperSize === '58mm' || paperSize === 'a4' ? paperSize : '80mm'}`,
    `pos-scale--${fontScale}`,
    full ? '' : 'pos-receipt--preview',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div ref={ref} className={containerClass}>
      {full && (
        <>
          <div className="pos-header">
            <h1 className="pos-shop-name">{shopName}</h1>
            {shopAddressLines.map((line, index) => (
              <p className="pos-shop-line" key={index}>{line}</p>
            ))}
            {shopPhone && <p className="pos-shop-line">Ph: {shopPhone}</p>}
            {shopEmail && <p className="pos-shop-line">{shopEmail}</p>}
            {shopGstNo && <p className="pos-shop-line">GSTIN: {shopGstNo}</p>}
            {customEntries.map(([key, value]) => (
              <p className="pos-shop-line" key={key}>{key}: {value}</p>
            ))}
          </div>
          <hr className="pos-rule" />
        </>
      )}

      <div className="pos-meta">
        {invoiceNumber && (
          <div className="pos-pair">
            <span className="pos-pair-label">Bill No</span>
            <span className="pos-pair-value pos-bill-no">{invoiceNumber}</span>
          </div>
        )}
        <div className="pos-pair">
          <span className="pos-pair-label">Date</span>
          <span className="pos-pair-value">{formattedDate}</span>
        </div>
        <div className="pos-pair">
          <span className="pos-pair-label">Order</span>
          <span className="pos-pair-value">{resolvedOrderType}</span>
        </div>
        {customerInfo?.name && (
          <div className="pos-pair">
            <span className="pos-pair-label">Guest</span>
            <span className="pos-pair-value">{customerInfo.name}</span>
          </div>
        )}
        {customerInfo?.phone && (
          <div className="pos-pair">
            <span className="pos-pair-label">Phone</span>
            <span className="pos-pair-value">{customerInfo.phone}</span>
          </div>
        )}
      </div>

      <hr className="pos-rule" />

      {narrow ? (
        <div>
          <div className="pos-items-header">
            <span>Item / Qty x Rate</span>
            <span>Amt</span>
          </div>
          <hr className="pos-rule" />
          <div className="pos-item-stack">
            {(items || []).map((item, idx) => (
              <div key={item.id || idx}>
                <p className="pos-item-name">
                  {item.item_name}{item.variant_name ? ` (${item.variant_name})` : ''}
                </p>
                <div className="pos-item-sub">
                  <span>{item.quantity} x {symbol}{Number(item.unit_price || 0).toFixed(2)}</span>
                  <span>{symbol}{Number(item.total_price || 0).toFixed(2)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <table className="pos-table">
          <thead>
            <tr>
              <th className="pos-col-item">Item</th>
              <th className="pos-col-qty">Qty</th>
              <th className="pos-col-rate">Rate</th>
              <th className="pos-col-total">Amt</th>
            </tr>
          </thead>
          <tbody>
            {(items || []).map((item, idx) => (
              <tr key={item.id || idx}>
                <td className="pos-col-item">
                  {item.item_name}{item.variant_name ? ` (${item.variant_name})` : ''}
                </td>
                <td className="pos-col-qty">{item.quantity}</td>
                <td className="pos-col-rate">{symbol}{Number(item.unit_price || 0).toFixed(2)}</td>
                <td className="pos-col-total">{symbol}{Number(item.total_price || 0).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <hr className="pos-rule" />

      <div className="pos-totals">
        <div className="pos-pair">
          <span className="pos-pair-label">Subtotal</span>
          <span className="pos-pair-value">{symbol}{Number(subtotal || 0).toFixed(2)}</span>
        </div>
        {Number(discount || 0) > 0 && (
          <div className="pos-pair">
            <span className="pos-pair-label">Discount</span>
            <span className="pos-pair-value">-{symbol}{Number(discount || 0).toFixed(2)}</span>
          </div>
        )}
        <div className="pos-pair">
          <span className="pos-pair-label">Tax ({taxPct}%)</span>
          <span className="pos-pair-value">{symbol}{Number(tax || 0).toFixed(2)}</span>
        </div>
      </div>

      <hr className="pos-rule pos-rule--strong" />

      <div className="pos-grand-total">
        <span>GRAND TOTAL</span>
        <span>{symbol}{Number(total || 0).toFixed(2)}</span>
      </div>

      <hr className="pos-rule pos-rule--strong" />

      {paymentMethod && (
        <div className="pos-pair pos-payment">
          <span className="pos-pair-label">Paid via</span>
          <span className="pos-pair-value">{String(paymentMethod).toUpperCase()}</span>
        </div>
      )}

      <div className="pos-footer">
        {full && footerMessage && <p className="pos-footer-thanks">{footerMessage}</p>}
        <p className="pos-footer-brand">Powered by Digitize</p>
      </div>
    </div>
  );
});

Invoice.displayName = 'Invoice';
export default Invoice;
