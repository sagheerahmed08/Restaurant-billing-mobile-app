import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { History } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/lib/supabase';
import { useMenu } from '@/hooks/useMenu';
import { useCounterOrder } from '@/hooks/useOrders';
import { computeOrderTotals } from '@/lib/orderTotals';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/components/ui/use-toast';
import OrderWorkspace from '@/components/order/OrderWorkspace';
import PaymentWorkspace from '@/components/order/PaymentWorkspace';
import SettledBill from '@/components/order/SettledBill';

const lineId = (menuItem, variant) => `${menuItem.id}__${variant?.name || ''}`;

const ORDER_TYPE_CONFIG = {
  dine_in: {
    title: 'Dine In',
    backPath: '/dine-in',
    doneLabel: 'Back to Dine In',
  },
  takeaway: {
    title: 'Take Away',
    backPath: '/takeaway',
    doneLabel: 'Back to Take Away',
  },
};

/**
 * Shared order-taking + payment + receipt flow used by both Dine In
 * (`/dine-in/new`) and Take Away (`/takeaway/new`).
 */
const CounterOrderView = ({ orderType = 'takeaway' }) => {
  const cfg = ORDER_TYPE_CONFIG[orderType] || ORDER_TYPE_CONFIG.takeaway;
  const navigate = useNavigate();
  const location = useLocation();
  // Opened automatically because the queue was empty: the queue page would
  // just send us back here, so Back leaves to the Dashboard instead, and the
  // header offers today's completed orders.
  const fromEmptyQueue = Boolean(location.state?.fromEmptyQueue);
  const completedCount = location.state?.completedCount;
  const leave = () => navigate(fromEmptyQueue ? '/' : cfg.backPath);
  const { menuItems } = useMenu();
  const { settings } = useShopSettings();
  const { can } = useAuth();
  const { toast } = useToast();
  const { createOrder, updateQueuedOrder } = useCounterOrder(orderType);
  // Settle from the queue opens the order here, with its lines loaded, so
  // staff can check or change it before going on to payment.
  const settleOrderId = location.state?.settleOrderId || null;
  const [queuedOrder, setQueuedOrder] = useState(null);
  const [loadingOrder, setLoadingOrder] = useState(Boolean(settleOrderId));
  const canSettle = can('orders.settle');

  const [step, setStep] = useState('order'); // 'order' | 'payment'
  const [items, setItems] = useState([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [discountType, setDiscountType] = useState('flat');
  const [discountValue, setDiscountValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [settledInvoice, setSettledInvoice] = useState(null);

  useEffect(() => {
    if (!settleOrderId) return undefined;
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('*, order_items(*)')
        .eq('id', settleOrderId)
        .single();
      if (cancelled) return;
      setLoadingOrder(false);
      if (error || !data || data.status !== 'open') {
        toast({
          title: 'Couldn’t open order',
          description: error?.message || 'It is no longer open. It may have been settled on another device.',
          variant: 'destructive',
        });
        navigate(cfg.backPath, { replace: true, state: { showQueue: true } });
        return;
      }
      setQueuedOrder(data);
      setItems((data.order_items || []).map((line) => ({
        id: `${line.menu_item_id || line.item_name}__${line.variant_name || ''}`,
        menu_item_id: line.menu_item_id,
        item_name: line.item_name,
        variant_name: line.variant_name,
        unit_price: Number(line.unit_price),
        quantity: line.quantity,
        total_price: Number(line.total_price),
      })));
      const defaultName = orderType === 'dine_in' ? 'Dine-in guest' : 'Walk-in customer';
      setCustomerName(data.customer_name && data.customer_name !== defaultName ? data.customer_name : '');
      setCustomerPhone(data.customer_phone || '');
      if (data.discount_type) setDiscountType(data.discount_type);
      if (Number(data.discount_value) > 0) setDiscountValue(String(data.discount_value));
    })();
    return () => { cancelled = true; };
  }, [settleOrderId, orderType, cfg.backPath, navigate, toast]);

  const addItem = (menuItem, variant) => {
    const id = lineId(menuItem, variant);
    const unitPrice = Number(variant ? variant.price : menuItem.price);
    setItems((current) => {
      const found = current.find((line) => line.id === id);
      if (found) {
        return current.map((line) => (line.id === id
          ? { ...line, quantity: line.quantity + 1, total_price: line.unit_price * (line.quantity + 1) }
          : line));
      }
      return [...current, {
        id,
        menu_item_id: menuItem.id,
        item_name: menuItem.name,
        variant_name: variant ? variant.name : null,
        unit_price: unitPrice,
        quantity: 1,
        total_price: unitPrice,
      }];
    });
  };

  const updateItemQuantity = (id, quantity) => {
    if (quantity < 1) return removeItem(id);
    setItems((current) => current.map((line) => (line.id === id
      ? { ...line, quantity, total_price: line.unit_price * quantity }
      : line)));
  };

  const removeItem = (id) => setItems((current) => current.filter((line) => line.id !== id));

  const { subtotal, discountAmount, taxAmount, totalAmount: total } = computeOrderTotals(items, {
    discountType,
    discountValue,
    taxRate: settings.taxRate,
  });

  useEffect(() => {
    if (items.length === 0 && step === 'payment') setStep('order');
  }, [items.length, step]);

  const orderPayload = useMemo(() => ({
    items,
    customerName: customerName.trim(),
    customerPhone: customerPhone.trim(),
    discountType,
    discountValue: parseFloat(discountValue) || 0,
    taxRate: settings.taxRate,
  }), [items, customerName, customerPhone, discountType, discountValue, settings.taxRate]);

  const sendToKitchen = async () => {
    setSaving(true);
    const order = queuedOrder
      ? await updateQueuedOrder({ ...orderPayload, orderId: queuedOrder.id, payment: null })
      : await createOrder({ ...orderPayload, payment: null });
    setSaving(false);
    if (order) {
      toast(queuedOrder
        ? { title: 'Order updated', description: `${order.invoice_number} is back in the queue.` }
        : { title: 'Order sent', description: `${order.invoice_number} is now pending in the kitchen.` });
      navigate(cfg.backPath);
    }
  };

  const confirmPayment = async ({ paymentMethod, amountReceived, change }) => {
    setSaving(true);
    const payment = { paymentMethod, amountReceived };
    const order = queuedOrder
      ? await updateQueuedOrder({ ...orderPayload, orderId: queuedOrder.id, payment })
      : await createOrder({ ...orderPayload, payment });
    setSaving(false);
    if (order) {
      toast({
        title: 'Payment Received',
        description: change > 0
          ? `${order.invoice_number} · Change ${settings.currency.symbol}${change.toFixed(2)}`
          : `${order.invoice_number} settled.`,
      });
      setSettledInvoice(order);
    }
  };

  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  if (settledInvoice) {
    return (
      <SettledBill
        invoice={settledInvoice}
        onDone={() => navigate(cfg.backPath, settleOrderId ? { replace: true } : undefined)}
        doneLabel={cfg.doneLabel}
      />
    );
  }

  return (
    <div className="space-y-6">
      {step === 'order' ? (
        <OrderWorkspace
          title={queuedOrder ? `Settle ${queuedOrder.invoice_number}` : cfg.title}
          subtitle={loadingOrder
            ? 'Loading order…'
            : itemCount === 0 ? 'No items in order' : `${itemCount} item${itemCount === 1 ? '' : 's'} in order`}
          onBack={settleOrderId ? () => navigate(cfg.backPath, { state: { showQueue: true } }) : leave}
          headerAction={fromEmptyQueue && (
            <Button
              variant="outline"
              className="h-9 rounded-xl text-xs shrink-0"
              onClick={() => navigate(cfg.backPath, { state: { showQueue: true, tab: 'completed' } })}
            >
              <History className="w-3.5 h-3.5 mr-1.5" />
              Completed today
              {typeof completedCount === 'number' && (
                <span className="ml-1 text-muted-foreground tabular-nums">{completedCount}</span>
              )}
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
          subtitle={`${queuedOrder ? `${queuedOrder.invoice_number} · ` : ''}${cfg.title} · ${itemCount} item${itemCount === 1 ? '' : 's'}`}
          onBack={() => setStep('order')}
          items={items}
          customerName={customerName}
          setCustomerName={setCustomerName}
          customerPhone={customerPhone}
          setCustomerPhone={setCustomerPhone}
          discountType={discountType}
          setDiscountType={setDiscountType}
          discountValue={discountValue}
          setDiscountValue={setDiscountValue}
          subtotal={subtotal}
          discountAmount={discountAmount}
          taxAmount={taxAmount}
          taxRate={settings.taxRate || 0}
          total={total}
          settings={settings}
          onConfirmPayment={canSettle ? confirmPayment : undefined}
          busy={saving}
          secondaryLabel={queuedOrder ? 'Save and pay later' : 'Send to kitchen (pay later)'}
          onSecondary={sendToKitchen}
        />
      )}
    </div>
  );
};

export default CounterOrderView;
