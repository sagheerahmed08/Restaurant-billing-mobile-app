import React from 'react';
import Invoice from '@/components/Invoice';

/**
 * Hidden print container rendering N copies (matching PrinterSettings.copies)
 * with page breaks between receipts so both SettledBill and OrderDetail
 * honor multi-copy printing consistently.
 */
const PrintableInvoiceCopies = React.forwardRef(({ copies = 1, ...invoiceProps }, ref) => {
  const count = Math.max(1, Number(copies) || 1);
  return (
    <div style={{ display: 'none' }} aria-hidden="true">
      <div ref={ref}>
        {Array.from({ length: count }).map((_, copy) => (
          <div key={copy} style={copy < count - 1 ? { pageBreakAfter: 'always' } : undefined}>
            <Invoice {...invoiceProps} />
          </div>
        ))}
      </div>
    </div>
  );
});

PrintableInvoiceCopies.displayName = 'PrintableInvoiceCopies';

export default PrintableInvoiceCopies;
