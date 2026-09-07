import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Bell, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { useMenu } from '@/hooks/useMenu';
import { useTableOrder } from '@/hooks/useOrders';
import { supabase } from '@/lib/supabase';
import OrderWorkspace from '@/components/order/OrderWorkspace';
import PaymentWorkspace from '@/components/order/PaymentWorkspace';
import PaymentModal from '@/components/PaymentModal';
import SettledBill from '@/components/order/SettledBill';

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

  const handleRequestBill = async () => {
    if (items.length === 0) {
      toast({ title: 'Nothing to bill', description: 'Add items to the order first.', variant: 'destructive' });
      return;
    }
    await requestBill();
    // The alert itself is derived from the table's status, so it reaches every
    // terminal; this only confirms the tap to whoever pressed it.
    toast({ title: 'Bill requested', description: `${tableName} is now waiting to settle.` });
  };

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
      <SettledBill
        invoice={settledInvoice}
        onDone={handleNewOrder}
        doneLabel="Back to Tables"
      />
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
            <Button variant="outline" className="h-9 rounded-xl shrink-0" onClick={handleRequestBill}>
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
