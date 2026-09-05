import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, ShoppingCart, Printer, MessageCircle, Bell, Loader2, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { useMenu } from '@/hooks/useMenu';
import { useTableOrder } from '@/hooks/useOrders';
import { useAppPrint } from '@/lib/print';
import { sendWhatsAppBill } from '@/lib/whatsapp';
import { supabase } from '@/lib/supabase';
import Invoice from '@/components/Invoice';
import MenuItemPicker from '@/components/tableorder/MenuItemPicker';
import OrderItemsList from '@/components/tableorder/OrderItemsList';
import SettlePanel from '@/components/tableorder/SettlePanel';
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
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="max-w-md mx-auto space-y-6 text-center py-10">
        <div className={`${settings.darkMode ? 'neumorphism-dark' : 'neumorphism'} rounded-xl p-8`}>
          <h2 className="text-2xl font-bold mb-2">Bill Settled</h2>
          <p className="text-muted-foreground mb-1">Invoice {settledInvoice.invoice_number}</p>
          <p className="text-3xl font-bold text-primary my-4">{settings.currency.symbol}{settledInvoice.total_amount.toFixed(2)}</p>
          <div className="space-y-3">
            <Button className="w-full" onClick={handlePrint}>
              <Printer className="w-4 h-4 mr-2" /> Print Bill
            </Button>
            {settledInvoice.customer_phone && (
              <Button className="w-full" variant="outline" onClick={handleSendWhatsApp} disabled={isSendingWhatsApp}>
                <MessageCircle className="w-4 h-4 mr-2" /> {isSendingWhatsApp ? 'Sending...' : 'Send via WhatsApp'}
              </Button>
            )}
            <Button className="w-full" variant="ghost" onClick={handleNewOrder}>
              Back to Tables
            </Button>
          </div>
        </div>
        <div style={{ display: 'none' }}>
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
      </motion.div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => (step === 'payment' ? setStep('order') : navigate('/tables'))}
            aria-label={step === 'payment' ? 'Back to order' : 'Back to tables'}
          >
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold">{tableName || 'Table'}</h1>
            <p className="text-sm text-muted-foreground">
              {step === 'payment' ? 'Payment' : (items.length === 0 ? 'No items yet' : `${items.length} item${items.length > 1 ? 's' : ''} in order`)}
            </p>
          </div>
        </div>
        {step === 'order' && (
          <Button variant="outline" onClick={requestBill}>
            <Bell className="w-4 h-4 mr-2" /> Request Bill
          </Button>
        )}
      </div>

      {step === 'order' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <div className={`${settings.darkMode ? 'neumorphism-dark' : 'neumorphism'} rounded-xl p-5`}>
              <h2 className="text-lg font-bold mb-4">Add Items</h2>
              <MenuItemPicker menuItems={menuItems} onAdd={addItem} settings={settings} />
            </div>
          </div>

          <div className={`${settings.darkMode ? 'neumorphism-dark' : 'neumorphism'} rounded-xl p-6 space-y-4`}>
            <h2 className="text-lg font-bold">Order</h2>
            {items.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <ShoppingCart className="w-10 h-10 mx-auto mb-3 opacity-40" />
                <p>No items yet</p>
              </div>
            ) : (
              <>
                <OrderItemsList items={items} updateItemQuantity={updateItemQuantity} removeItem={removeItem} settings={settings} />
                <Button className="w-full" size="lg" onClick={() => setStep('payment')}>
                  Next: Payment <ArrowRight className="w-4 h-4 ml-2" />
                </Button>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className={`max-w-lg mx-auto ${settings.darkMode ? 'neumorphism-dark' : 'neumorphism'} rounded-xl p-6`}>
          <h2 className="text-lg font-bold mb-4">Customer & Payment</h2>
          <SettlePanel
            customerName={customerName} setCustomerName={setCustomerName}
            customerPhone={customerPhone} setCustomerPhone={setCustomerPhone}
            discountType={discountType} setDiscountType={setDiscountType}
            discountValue={discountValue} setDiscountValue={setDiscountValue}
            subtotal={subtotal} discountAmount={discountAmount} taxAmount={taxAmount} taxRate={settings.taxRate || 0} total={total}
            settings={settings}
            onSettle={handleSettle}
            disabled={isSettling}
          />
        </div>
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
