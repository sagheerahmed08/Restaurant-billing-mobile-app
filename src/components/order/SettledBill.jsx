import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, ReceiptText, Printer, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { useAppPrint } from '@/lib/print';
import { sendWhatsAppBill } from '@/lib/whatsapp';
import Invoice from '@/components/Invoice';
import { usePrinterSettings } from '@/hooks/usePrinterSettings';

/**
 * Confirmation shown after a bill is settled, for both dine-in and takeaway.
 * Owns the print ref and the WhatsApp send so the two callers only supply the
 * settled order and where "done" leads.
 *
 * `invoice` is the settled order row plus its `items`.
 */
const SettledBill = ({ invoice, onDone, doneLabel = 'Done' }) => {
  const { settings } = useShopSettings();
  const { toast } = useToast();
  const invoiceRef = useRef();
  const handlePrint = useAppPrint(invoiceRef);
  const [sending, setSending] = useState(false);
  const { printer } = usePrinterSettings();
  const autoPrinted = useRef(false);

  // Print on settle, once per settled bill: without the guard a re-render would
  // fire the print dialog again.
  useEffect(() => {
    if (printer.autoPrint && !autoPrinted.current) {
      autoPrinted.current = true;
      handlePrint();
    }
  }, [printer.autoPrint, handlePrint]);

  const invoiceProps = {
    items: invoice.items,
    customerInfo: { name: invoice.customer_name, phone: invoice.customer_phone },
    tableName: invoice.table_name,
    subtotal: invoice.subtotal,
    discount: invoice.discount_amount,
    tax: invoice.tax_amount,
    total: invoice.total_amount,
    invoiceNumber: invoice.invoice_number,
    paymentMethod: invoice.payment_method,
    orderType: invoice.order_type,
    date: invoice.closed_at || invoice.created_at,
  };

  const sendWhatsApp = async () => {
    setSending(true);
    try {
      await sendWhatsAppBill({ order: invoice, items: invoice.items, settings });
      toast({ title: 'Sent', description: 'Bill sent via WhatsApp.' });
    } catch (error) {
      toast({ title: 'WhatsApp Send Failed', description: error.message, variant: 'destructive' });
    } finally {
      setSending(false);
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="max-w-lg mx-auto space-y-4">
      <section className="rounded-2xl bg-card border border-border p-5 text-center">
        <div className="w-12 h-12 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto mb-3">
          <CheckCircle2 className="w-6 h-6" />
        </div>
        <h1 className="text-xl font-bold tracking-tight">Bill Settled</h1>
        <p className="text-xs text-muted-foreground mt-0.5">Invoice {invoice.invoice_number}</p>
        <p className="text-3xl font-bold tabular-nums mt-3">
          {settings.currency.symbol}{Number(invoice.total_amount).toFixed(2)}
        </p>
        <p className="text-xs text-muted-foreground mt-1">
          Paid by {invoice.payment_method}
          {invoice.table_name ? ` · ${invoice.table_name}` : ' · Take Away'}
        </p>
      </section>

      <section className="rounded-2xl bg-card border border-border p-4 space-y-3">
        <div className="flex items-center gap-2">
          <ReceiptText className="w-4 h-4 text-primary" />
          <h2 className="text-sm font-bold">Invoice Preview</h2>
        </div>
        <div className="rounded-xl border border-border bg-neutral-100 dark:bg-neutral-800 p-3 max-h-[46vh] overflow-y-auto custom-scrollbar flex justify-center">
          <div className="w-full shadow-sm">
            <Invoice variant="compact" {...invoiceProps} />
          </div>
        </div>
      </section>

      {/*
        The printed copy keeps the shop header, GSTIN, return policy and closing
        line that the preview omits, so what leaves the printer is still a
        complete invoice.
      */}
      {/* One node holds the ref and every requested copy, so the print job
          carries them all rather than opening the dialog repeatedly. */}
      <div style={{ display: 'none' }} aria-hidden="true">
        <div ref={invoiceRef}>
          {Array.from({ length: Math.max(1, printer.copies || 1) }).map((_, copy) => (
            <div key={copy} style={{ pageBreakAfter: 'always' }}>
              <Invoice {...invoiceProps} />
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <Button className="w-full h-12 rounded-xl text-base" onClick={handlePrint}>
          <Printer className="w-4 h-4 mr-2" /> Print Bill
        </Button>
        {invoice.customer_phone && (
          <Button className="w-full h-12 rounded-xl" variant="outline" onClick={sendWhatsApp} disabled={sending}>
            <MessageCircle className="w-4 h-4 mr-2" /> {sending ? 'Sending…' : 'Send via WhatsApp'}
          </Button>
        )}
        <Button className="w-full h-12 rounded-xl" variant="ghost" onClick={onDone}>
          {doneLabel}
        </Button>
      </div>
    </motion.div>
  );
};

export default SettledBill;
