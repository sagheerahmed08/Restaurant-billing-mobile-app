import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Printer, MessageCircle, Bell, Loader2, CheckCircle2, ReceiptText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { useMenu } from '@/hooks/useMenu';
import { useTableOrder } from '@/hooks/useOrders';
import { useAppPrint } from '@/lib/print';
import { sendWhatsAppBill } from '@/lib/whatsapp';
import { supabase } from '@/lib/supabase';
import Invoice from '@/components/Invoice';
import OrderWorkspace from '@/components/order/OrderWorkspace';
import PaymentWorkspace from '@/components/order/PaymentWorkspace';
import PaymentModal from '@/components/PaymentModal';

const TableOrder = () => {
  const { tableId } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { settings } = useShopSettings();
  const { menuItems } = useMenu();
  const [tableName, setTableName] = useState('');
  const { order, items, loading, addItem, updateItemQuantity, removeItem, settleOrder, requestBill } = useTableOrder(tableId, tableName);

  const [step, setStep] = useState('order'); // 'order' | 'payment'
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [discountType, setDiscountType] = useState('flat');
  const [discountValue, setDiscountValue] = useState('');
  const [showPayment, setShowPayment] = useState(false);
  const [isSettling, setIsSettling] = useState(false);
  const [settledInvoice, setSettledInvoice] = useState(null);
  const [isSendingWhatsApp, setIsSendingWhatsApp] = useState(false);

  const invoiceRef = useRef();
  const handlePrint = useAppPrint(invoiceRef);

  useEffect(() => {
    const fetchTableName = async () => {
      const { data } = await supabase.from('restaurant_tables').select('name').eq('id', tableId).single();
      if (data) setTableName(data.name);
    };
    fetchTableName();
  }, [tableId]);

  const subtotal = items.reduce((sum, i) => sum + i.total_price, 0);
  const discountAmount = discountType === 'percent'
    ? subtotal * ((parseFloat(discountValue) || 0) / 100)
    : Math.min(parseFloat(discountValue) || 0, subtotal);
  const taxableAmount = Math.max(subtotal - discountAmount, 0);
  const taxAmount = taxableAmount * (settings.taxRate || 0);
  const total = taxableAmount + taxAmount;

  const handleSettle = () => {
    if (items.length === 0) {
      toast({ title: 'No Items', description: 'Add items to the order before settling.', variant: 'destructive' });
      return;
    }
    setShowPayment(true);
  };

  const handleConfirmPayment = async ({ paymentMethod, amountReceived, change }) => {
    setIsSettling(true);
    const result = await settleOrder({
      paymentMethod,
      amountReceived,
      customerName,
      customerPhone,
      discountType,
      discountValue: parseFloat(discountValue) || 0,
      taxRate: settings.taxRate,
    });
    setIsSettling(false);
    if (result) {
      setShowPayment(false);
      setSettledInvoice(result);
      toast({
        title: 'Payment Received',
        description: change > 0
          ? `Invoice ${result.invoice_number} · Change ${settings.currency.symbol}${change.toFixed(2)}`
          : `Invoice ${result.invoice_number} generated.`,
      });
    }
  };

  const handleSendWhatsApp = async () => {
    if (!settledInvoice) return;
    setIsSendingWhatsApp(true);
    try {
      await sendWhatsAppBill({ order: settledInvoice, items: settledInvoice.items, settings });
      toast({ title: 'Sent', description: 'Bill sent via WhatsApp.' });
    } catch (error) {
      toast({ title: 'WhatsApp Send Failed', description: error.message, variant: 'destructive' });
    } finally {
      setIsSendingWhatsApp(false);
    }
  };

  const handleNewOrder = () => {
    setSettledInvoice(null);
    setCustomerName('');
    setCustomerPhone('');
    setDiscountValue('');
    setStep('order');
    navigate('/tables');
  };

  useEffect(() => {
    if (items.length === 0 && step === 'payment') {
      setStep('order');
    }
  }, [items.length, step]);

  if (loading && !order) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (settledInvoice) {
    return (
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="max-w-lg mx-auto space-y-4">
        <section className="rounded-2xl bg-card border border-border p-5 text-center">
          <div className="w-12 h-12 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto mb-3">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold tracking-tight">Bill Settled</h1>
          <p className="text-xs text-muted-foreground mt-0.5">Invoice {settledInvoice.invoice_number}</p>
          <p className="text-3xl font-bold tabular-nums mt-3">
            {settings.currency.symbol}{Number(settledInvoice.total_amount).toFixed(2)}
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            Paid by {settledInvoice.payment_method}
            {settledInvoice.table_name ? ` · ${settledInvoice.table_name}` : ''}
          </p>
        </section>

        <section className="rounded-2xl bg-card border border-border p-4 space-y-3">
          <div className="flex items-center gap-2">
            <ReceiptText className="w-4 h-4 text-primary" />
            <h2 className="text-sm font-bold">Invoice Preview</h2>
          </div>
          <div className="rounded-xl border border-border bg-neutral-100 dark:bg-neutral-800 p-3 max-h-[46vh] overflow-y-auto custom-scrollbar flex justify-center">
            <div className="w-full max-w-[80mm] shadow-sm">
              <Invoice
                variant="compact"
                items={settledInvoice.items}
                customerInfo={{ name: settledInvoice.customer_name, phone: settledInvoice.customer_phone }}
                tableName={settledInvoice.table_name}
                subtotal={settledInvoice.subtotal}
                discount={settledInvoice.discount_amount}
                tax={settledInvoice.tax_amount}
                total={settledInvoice.total_amount}
                invoiceNumber={settledInvoice.invoice_number}
                paymentMethod={settledInvoice.payment_method}
              />
            </div>
          </div>
        </section>

        {/*
          The printed copy keeps the shop header, GSTIN, return policy and
          closing line that the preview omits, so what comes out of the printer
          is still a complete invoice. Kept off screen rather than rendered
          twice visibly.
        */}
        <div style={{ display: 'none' }} aria-hidden="true">
          <Invoice
            ref={invoiceRef}
            items={settledInvoice.items}
            customerInfo={{ name: settledInvoice.customer_name, phone: settledInvoice.customer_phone }}
            tableName={settledInvoice.table_name}
            subtotal={settledInvoice.subtotal}
            discount={settledInvoice.discount_amount}
            tax={settledInvoice.tax_amount}
            total={settledInvoice.total_amount}
            invoiceNumber={settledInvoice.invoice_number}
            paymentMethod={settledInvoice.payment_method}
          />
        </div>

        <div className="space-y-2">
          <Button className="w-full h-12 rounded-xl text-base" onClick={handlePrint}>
            <Printer className="w-4 h-4 mr-2" /> Print Bill
          </Button>
          {settledInvoice.customer_phone && (
            <Button className="w-full h-12 rounded-xl" variant="outline" onClick={handleSendWhatsApp} disabled={isSendingWhatsApp}>
              <MessageCircle className="w-4 h-4 mr-2" /> {isSendingWhatsApp ? 'Sending…' : 'Send via WhatsApp'}
            </Button>
          )}
          <Button className="w-full h-12 rounded-xl" variant="ghost" onClick={handleNewOrder}>
            Back to Tables
          </Button>
        </div>
      </motion.div>
    );
  }

  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className="space-y-6">
      {step === 'order' ? (
        <OrderWorkspace
          title={tableName || 'Table'}
          subtitle={itemCount === 0 ? 'No items in order' : `${itemCount} item${itemCount === 1 ? '' : 's'} in order`}
          onBack={() => navigate('/tables')}
          headerAction={(
            <Button variant="outline" className="h-9 rounded-xl shrink-0" onClick={requestBill}>
              <Bell className="w-4 h-4 mr-1.5" /> Request Bill
            </Button>
          )}
          menuItems={menuItems}
          onAddItem={addItem}
          items={items}
          updateItemQuantity={updateItemQuantity}
          removeItem={removeItem}
          settings={settings}
          total={total}
          onNext={() => setStep('payment')}
        />
      ) : (
        <PaymentWorkspace
          title="Payment"
          subtitle={`${tableName || 'Table'} · ${itemCount} item${itemCount === 1 ? '' : 's'}`}
          onBack={() => setStep('order')}
          customerName={customerName} setCustomerName={setCustomerName}
          customerPhone={customerPhone} setCustomerPhone={setCustomerPhone}
          discountType={discountType} setDiscountType={setDiscountType}
          discountValue={discountValue} setDiscountValue={setDiscountValue}
          subtotal={subtotal} discountAmount={discountAmount} taxAmount={taxAmount}
          taxRate={settings.taxRate || 0} total={total}
          settings={settings}
          onSettle={handleSettle}
          disabled={isSettling}
        />
      )}

      <PaymentModal
        open={showPayment}
        onOpenChange={setShowPayment}
        total={total}
        onConfirm={handleConfirmPayment}
        busy={isSettling}
      />
    </div>
  );
};

export default TableOrder;
