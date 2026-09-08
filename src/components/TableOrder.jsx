import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Bell, Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/components/ui/use-toast';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { useAuth } from '@/contexts/AuthContext';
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
  const [tableStatus, setTableStatus] = useState(null);
  const { order, items, loading, addItem, updateItemQuantity, removeItem, settleOrder, requestBill, cancelBillRequest, closeOrder } = useTableOrder(tableId, tableName);
  const [confirmClose, setConfirmClose] = useState(false);
  const { can } = useAuth();
  const maySettle = can('orders.settle');
  const mayCloseFree = can('orders.close_free');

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
      const { data } = await supabase.from('restaurant_tables').select('name, status').eq('id', tableId).single();
      if (data) { setTableName(data.name); setTableStatus(data.status); }
    };
    fetchTableName();
    // Another terminal may withdraw the request, and the button must not keep
    // claiming a bill is pending.
    const channel = supabase
      .channel(`table_status_${tableId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'restaurant_tables', filter: `id=eq.${tableId}` },
        (payload) => setTableStatus(payload.new?.status ?? null)
      )
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [tableId]);

  const subtotal = items.reduce((sum, i) => sum + i.total_price, 0);
  const discountAmount = discountType === 'percent'
    ? subtotal * ((parseFloat(discountValue) || 0) / 100)
    : Math.min(parseFloat(discountValue) || 0, subtotal);
  const taxableAmount = Math.max(subtotal - discountAmount, 0);
  const taxAmount = taxableAmount * (settings.taxRate || 0);
  const total = taxableAmount + taxAmount;

  const billRequested = tableStatus === 'bill_requested';

  // One button, two directions: ask for the bill, or withdraw the request if it
  // was raised by mistake. The dashboard alert is derived from the same status,
  // so withdrawing clears it everywhere without any extra bookkeeping.
  const handleRequestBill = async () => {
    if (billRequested) {
      setTableStatus('occupied');
      await cancelBillRequest();
      toast({ title: 'Request cancelled', description: `${tableName} is no longer waiting to settle.` });
      return;
    }
    if (items.length === 0) {
      toast({ title: 'Nothing to bill', description: 'Add items to the order first.', variant: 'destructive' });
      return;
    }
    setTableStatus('bill_requested');
    await requestBill();
    toast({ title: 'Bill requested', description: `${tableName} is now waiting to settle.` });
  };

  const handleCloseOrder = async () => {
    setConfirmClose(false);
    const closed = await closeOrder();
    if (closed) {
      toast({ title: 'Order closed', description: `${tableName} is free again. Nothing was charged.` });
      navigate('/tables');
    }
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
            <Button
              variant={billRequested ? 'destructive' : 'outline'}
              className="tap-safe h-9 rounded-xl shrink-0"
              onClick={handleRequestBill}
              aria-pressed={billRequested}
            >
              {billRequested
                ? <><X className="w-4 h-4 mr-1.5" /> Bill requested</>
                : <><Bell className="w-4 h-4 mr-1.5" /> Request Bill</>}
            </Button>
          )}
          menuItems={menuItems}
          onAddItem={addItem}
          items={items}
          updateItemQuantity={updateItemQuantity}
          removeItem={removeItem}
          settings={settings}
          total={total}
          onNext={maySettle ? () => setStep('payment') : undefined}
          onCloseOrder={order && mayCloseFree ? () => setConfirmClose(true) : undefined}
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

      <AlertDialog open={confirmClose} onOpenChange={setConfirmClose}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Close {tableName} without charging?</AlertDialogTitle>
            <AlertDialogDescription>
              {itemCount} item{itemCount === 1 ? '' : 's'} worth {settings.currency.symbol}{total.toFixed(2)} will
              not be billed. The table is freed and the order is kept in history as cancelled.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep order</AlertDialogCancel>
            <AlertDialogAction onClick={handleCloseOrder} className="bg-red-600 hover:bg-red-700">
              Close order
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default TableOrder;
