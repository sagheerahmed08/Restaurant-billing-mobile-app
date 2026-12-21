import React from 'react';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { usePrinterSettings, paperClasses } from '@/hooks/usePrinterSettings';

/**
 * `variant` "full" is the printed receipt and keeps the shop header, return
 * policy and closing line — a bill without the shop name and GSTIN is not a
 * valid invoice. "compact" is the on-screen preview, which drops those blocks
 * because the person looking at it already knows which restaurant they are in
 * and is checking the lines and the total.
 */
const Invoice = React.forwardRef(({
  items = [], customerInfo, tableName, subtotal = 0, discount = 0, tax = 0, total = 0,
  invoiceNumber, paymentMethod, orderType, date, variant = 'full',
}, ref) => {
  const { settings } = useShopSettings();
  const { printer } = usePrinterSettings();
  const shopAddressLines = settings.address?.split(', ') || [];
  const full = variant !== 'compact';
  // The printed copy follows this terminal's paper and type size; the on-screen
  // preview stays fluid so it fits a phone whatever the printer is set to.
  const { width, font } = paperClasses(printer.paperSize, printer.fontScale);
  // 58mm leaves roughly 187px of printable width. Four columns cannot fit that:
  // the money columns collide and item names shred into one word per line. Narrow
  // paper gets a stacked row per item instead, which is how thermal receipts are
  // normally laid out at this size.
  const narrow = printer.paperSize === '58mm';
  // Preview mirrors the chosen paper so what's on screen matches what prints.
  const previewWidth = { '58mm': 'max-w-[58mm]', a4: 'max-w-[210mm]' }[printer.paperSize] || 'max-w-[80mm]';

  return (
    // The printed copy must stay exactly 80mm to match the thermal roll. The
    // on-screen preview is a separate render, so it can shrink to fit a narrow
    // phone instead of overflowing its container and looking left-aligned.
    <div
      ref={ref}
      className={`${narrow ? 'p-2' : 'p-4'} font-mono bg-white text-black ${font} ${full ? width : `w-full ${previewWidth} mx-auto`}`}
    >
      {full && (
        <>
          <div className="text-center mb-3">
            <h1 className="text-lg font-bold uppercase">{settings.shopName}</h1>
            {shopAddressLines.map((line, index) => (
              <p key={index}>{line}</p>
            ))}
            {settings.phone && <p>Phone: {settings.phone}</p>}
            {settings.email && <p>Email: {settings.email}</p>}
            {settings.gstNo && <p>GSTIN: {settings.gstNo}</p>}
            {Object.entries(settings.customFields || {}).length > 0 && (
              <div className="mb-2">
                {Object.entries(settings.customFields).map(([key, value]) => (
                  <p key={key}>{key}: {value}</p>
                ))}
              </div>
            )}
          </div>

          <hr className="my-2 border-black border-dashed" />
        </>
      )}

      <div className="mb-2">
        <p>Invoice No: {invoiceNumber}</p>
        <p>Date: {new Date(date || Date.now()).toLocaleDateString()}</p>
        {/* Fall back to the table for older rows written before order_type
            existed: a bill with a table was a dine-in. */}
        <p>Type: {(orderType || (tableName ? 'dine_in' : 'takeaway')) === 'takeaway' ? 'Take Away' : 'Dine In'}</p>
        {tableName && <p>Table: {tableName}</p>}
      </div>

      {customerInfo && (customerInfo.name || customerInfo.phone) && (
        <div className="mb-2">
          {customerInfo.name && <p>Customer: {customerInfo.name}</p>}
          {customerInfo.phone && <p>Phone: {customerInfo.phone}</p>}
        </div>
      )}

      <hr className="my-2 border-black border-dashed" />

      {narrow ? (
        // Name on its own line, then quantity x rate on the left with the line
        // total on the right - no column can be squeezed out.
        <div className="mb-2 space-y-1">
          {(items || []).map((item) => (
            <div key={item.id}>
              <p className="[overflow-wrap:anywhere]">
                {item.item_name}{item.variant_name ? ` (${item.variant_name})` : ''}
              </p>
              <div className="flex justify-between gap-2">
                <span className="whitespace-nowrap">
                  {item.quantity} x {settings.currency.symbol}{Number(item.unit_price || 0).toFixed(2)}
                </span>
                <span className="whitespace-nowrap">
                  {settings.currency.symbol}{Number(item.total_price || 0).toFixed(2)}
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        // table-fixed keeps the columns at these widths whatever the item names
        // are. Without it a single long unbroken name stretches the table past
        // the roll, pushing Rate and Total off the paper.
        <table className="w-full mb-2 table-fixed">
        <thead>
          {/*
            Money columns get the width they actually need. At 15% of an 80mm
            roll the Rate column is about 41px, but a price like ₹200.00 needs
            roughly 50px in this mono face, so it spilled into the Total beside
            it. The name column absorbs the difference and wraps instead.
          */}
          <tr>
            <th className="text-left w-[38%]">Item</th>
            <th className="text-center w-[12%]">Qty</th>
            <th className="text-right w-[24%]">Rate</th>
            <th className="text-right w-[26%]">Total</th>
          </tr>
        </thead>
        <tbody>
          {(items || []).map((item) => (
            <tr key={item.id}>
              {/* break-words so a name with no spaces still wraps in its column */}
              <td className="break-words pr-1 align-top">{item.item_name}{item.variant_name ? ` (${item.variant_name})` : ''}</td>
              <td className="text-center align-top whitespace-nowrap">{item.quantity}</td>
              <td className="text-right align-top whitespace-nowrap pl-1">{settings.currency.symbol}{Number(item.unit_price || 0).toFixed(2)}</td>
              <td className="text-right align-top whitespace-nowrap pl-1">{settings.currency.symbol}{Number(item.total_price || 0).toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      )}

      <hr className="my-2 border-black border-dashed" />

      <div className="space-y-1">
        <div className="flex justify-between">
          <span>Subtotal:</span>
          <span>{settings.currency.symbol}{Number(subtotal || 0).toFixed(2)}</span>
        </div>
        {Number(discount || 0) > 0 && (
          <div className="flex justify-between">
            <span>Discount:</span>
            <span>-{settings.currency.symbol}{Number(discount || 0).toFixed(2)}</span>
          </div>
        )}
        <div className="flex justify-between">
          <span>Tax ({(Number(settings.taxRate || 0) * 100).toFixed(0)}%):</span>
          <span>{settings.currency.symbol}{Number(tax || 0).toFixed(2)}</span>
        </div>
        <div className="flex justify-between font-bold text-sm">
          <span>Grand Total:</span>
          <span>{settings.currency.symbol}{Number(total || 0).toFixed(2)}</span>
        </div>
      </div>

      <hr className="my-2 border-black border-dashed" />

      <div className="mb-2">
        <p>Payment Method: {paymentMethod}</p>
      </div>

      {full && settings.returnPolicy && (
        <>
          <hr className="my-2 border-black border-dashed" />
          <p>Return Policy:</p>
          <div className="text-center mt-2">
            <p className="text-xs">{settings.returnPolicy}</p>
          </div>
        </>
      )}

      {full && (
        <div className="text-center mt-3">
          <p>Thank you for dining with us!</p>
        </div>
      )}
    </div>
  );
});

Invoice.displayName = 'Invoice';
export default Invoice;
