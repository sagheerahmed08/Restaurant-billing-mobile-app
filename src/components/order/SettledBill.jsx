import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ReceiptText, Printer, MessageCircle, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { useAppPrint } from '@/lib/print';
import { shareWhatsAppBill } from '@/lib/whatsapp';
import { supabase } from '@/lib/supabase';
import { formatMoney } from '@/lib/format';
import { notifySuccess } from '@/lib/haptics';
import { useLocalVideoSrc } from '@/hooks/useLocalVideoSrc';
import Invoice from '@/components/Invoice';
import PrintableInvoiceCopies from '@/components/order/PrintableInvoiceCopies';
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
  const [sending, setSending] = useState(false);
  const { printer } = usePrinterSettings();
  const autoPrinted = useRef(false);

  const invoiceProps = {
    items: invoice.items,
    customerInfo: { name: invoice.customer_name, phone: invoice.customer_phone },
    subtotal: invoice.subtotal,
    discount: invoice.discount_amount,
    tax: invoice.tax_amount,
    total: invoice.total_amount,
    invoiceNumber: invoice.invoice_number,
    paymentMethod: invoice.payment_method,
    orderType: invoice.order_type,
    date: invoice.closed_at || invoice.created_at,
  };

  const handlePrint = useAppPrint(invoiceRef, { receiptData: invoiceProps });

  // Print on settle, once per settled bill: without the guard a re-render would
  // fire the print dialog again.
  useEffect(() => {
    if (printer.autoPrint && !autoPrinted.current) {
      autoPrinted.current = true;
      handlePrint();
    }
  }, [printer.autoPrint, handlePrint]);

  const sendWhatsApp = async () => {
    setSending(true);
    try {
      const result = await shareWhatsAppBill({ order: invoice, items: invoice.items, settings });
      if (result.mode === 'cloud' && invoice.id) {
        await supabase.from('orders').update({ whatsapp_status: 'sent' }).eq('id', invoice.id);
        toast({ title: 'Sent', description: 'Bill sent via WhatsApp.' });
      }
    } catch (error) {
      if (invoice.id && settings.whatsappPhoneNumberId) {
        await supabase.from('orders').update({ whatsapp_status: 'failed' }).eq('id', invoice.id);
      }
      const msg = error?.message || '';
      const notDeployed = /404|not found|failed to send a request to the edge function/i.test(msg);
      toast({
        title: 'WhatsApp Share Failed',
        description: notDeployed
          ? 'The send-whatsapp-bill Supabase Edge Function is not deployed yet.'
          : msg,
        variant: 'destructive',
      });
    } finally {
      setSending(false);
    }
  };

  const baseUrl = import.meta.env.BASE_URL || './';
  const bannerPoster = `${baseUrl}settled-banner-poster.jpg`;
  const bannerVideo = `${baseUrl}settled-banner.mp4`;
  const resolvedBannerVideo = useLocalVideoSrc(bannerVideo);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    notifySuccess();
  }, []);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (mq) setReduceMotion(mq.matches);
  }, []);

  return (
    /*
      Fills exactly one screen (`.fit-screen`) at every size; only the
      receipt scrolls, and only when the bill is long.
      Phone / portrait tablet: compact confirmation on top, the receipt fills
      the middle, the actions sit at the bottom.
      Landscape tablet and up: the confirmation fills the left column with the
      actions under it; the receipt fills the whole right column. Short bills
      sit centred in the receipt tray, like a slip of paper.
    */
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="fit-screen max-w-lg md:max-w-2xl lg:max-w-6xl mx-auto w-full grid gap-4 grid-rows-[auto_minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)_auto]"
    >
      <section className="relative overflow-hidden rounded-2xl border border-emerald-500/30 bg-[#071914] text-white p-4 sm:p-6 text-center shadow-lg lg:col-start-1 lg:row-start-1 lg:flex lg:flex-col lg:items-center lg:justify-center">
        {/* HyperFrames celebratory emerald & gold ambient graphic */}
        <div className="absolute inset-0 pointer-events-none select-none" aria-hidden="true">
          {reduceMotion || !resolvedBannerVideo ? (
            <img src={bannerPoster} alt="" className="w-full h-full object-cover" />
          ) : (
            <video
              src={resolvedBannerVideo}
              poster={bannerPoster}
              autoPlay
              loop
              muted
              playsInline
              preload="auto"
              className="w-full h-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-black/15 via-transparent to-black/35" />
        </div>

        <div className="relative z-10">
          <motion.div
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 380, damping: 22 }}
            className="w-11 h-11 sm:w-14 sm:h-14 rounded-full bg-emerald-400/20 border border-emerald-300/40 backdrop-blur-md text-emerald-300 flex items-center justify-center mx-auto mb-2 sm:mb-3 shadow-[0_8px_24px_-6px_rgba(16,185,129,0.5)]"
          >
            <svg viewBox="0 0 24 24" className="w-7 h-7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <motion.path
                d="M20 6 9 17l-5-5"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.42, delay: 0.12, ease: 'easeOut' }}
              />
            </svg>
          </motion.div>
          <h1 className="text-xl lg:text-2xl font-bold tracking-tight text-white">Bill settled</h1>
          <p className="text-xs text-emerald-100/75 mt-0.5">Invoice {invoice.invoice_number}</p>
          <motion.p
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.12, duration: 0.25 }}
            className="text-3xl lg:text-5xl font-bold tabular-nums mt-2 sm:mt-3 text-white"
          >
            {formatMoney(invoice.total_amount, settings.currency)}
          </motion.p>
          <p className="text-xs text-emerald-100/80 mt-1">
            Paid by {invoice.payment_method}
            {(invoice.order_type || (invoice.table_name ? 'dine_in' : 'takeaway')) === 'takeaway'
              ? ' · Take Away'
              : ' · Dine In'}
          </p>
        </div>
      </section>

      <section className="rounded-2xl bg-card border border-border p-4 flex flex-col gap-3 min-h-0 lg:col-start-2 lg:row-start-1">
        <div className="flex items-center gap-2">
          <ReceiptText className="w-4 h-4 text-primary" />
          <h2 className="text-sm font-bold">Invoice preview</h2>
        </div>
        <div className="flex-1 min-h-0 rounded-xl border border-border bg-neutral-100 dark:bg-neutral-800 p-3 overflow-y-auto overscroll-contain custom-scrollbar scroll-fade-y flex flex-col">
          {/* m-auto centres a short receipt; a long one starts at the top and scrolls. */}
          <div className="w-full max-w-sm m-auto shadow-sm">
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
      <PrintableInvoiceCopies ref={invoiceRef} copies={printer.copies} {...invoiceProps} />

      {/*
        One action bar under both columns (tablet) / under the receipt (phone).
        Left to right: the way out, the optional WhatsApp send, then Print —
        the main action, widest and on the right where the thumb rests.
        Phone: Back and Print share a row; WhatsApp gets its own row above.
      */}
      <div className="grid gap-2 grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:col-span-2 lg:row-start-2 lg:grid-cols-[1fr_1fr_2fr]">
        <Button className="h-12 rounded-xl whitespace-nowrap" variant="outline" onClick={onDone} aria-label={doneLabel}>
          <ArrowLeft className="w-4 h-4 mr-2" />
          {/* "Back to Take Away" doesn't fit half a phone width; "Back" does. */}
          <span className="sm:hidden">Back</span>
          <span className="hidden sm:inline">{doneLabel}</span>
        </Button>
        <Button
          className="h-12 rounded-xl col-span-2 -order-1 lg:order-none lg:col-span-1 border-emerald-500/30 bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/25 dark:text-emerald-300"
          variant="outline"
          onClick={sendWhatsApp}
          disabled={sending}
        >
          <MessageCircle className="w-4 h-4 mr-2" />
          {sending ? 'Sharing…' : (invoice.customer_phone && settings.whatsappPhoneNumberId ? 'Send via WhatsApp' : 'Share via WhatsApp')}
        </Button>
        <Button className="h-12 rounded-xl text-base" onClick={handlePrint}>
          <Printer className="w-4 h-4 mr-2" /> Print bill
        </Button>
      </div>


    </motion.div>
  );
};

export default SettledBill;
