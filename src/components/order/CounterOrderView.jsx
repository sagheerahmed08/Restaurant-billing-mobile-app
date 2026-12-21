import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMenu } from '@/hooks/useMenu';
import { useCounterOrder } from '@/hooks/useOrders';
import { computeOrderTotals } from '@/lib/orderTotals';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/components/ui/use-toast';
import OrderWorkspace from '@/components/order/OrderWorkspace';
import PaymentWorkspace from '@/components/order/PaymentWorkspace';
import PaymentModal from '@/components/PaymentModal';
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
  const { menuItems } = useMenu();
  const { settings } = useShopSettings();
  const { can } = useAuth();
  const { toast } = useToast();
  const { createOrder } = useCounterOrder(orderType);
  const canSettle = can('orders.settle');

  const [step, setStep] = useState('order'); // 'order' | 'payment'
  const [items, setItems] = useState([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [discountType, setDiscountType] = useState('flat');
  const [discountValue, setDiscountValue] = useState('');
  const [showPayment, setShowPayment] = useState(false);
  const [saving, setSaving] = useState(false);
  const [settledInvoice, setSettledInvoice] = useState(null);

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
    const order = await createOrder({ ...orderPayload, payment: null });
    setSaving(false);
    if (order) {
      toast({ title: 'Order sent', description: `${order.invoice_number} is now pending in the kitchen.` });
      navigate(cfg.backPath);
    }
  };

  const confirmPayment = async ({ paymentMethod, amountReceived, change }) => {
    setSaving(true);
    const order = await createOrder({ ...orderPayload, payment: { paymentMethod, amountReceived } });
    setSaving(false);
    if (order) {
      setShowPayment(false);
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
        onDone={() => navigate(cfg.backPath)}
        doneLabel={cfg.doneLabel}
      />
    );
  }

  return (
    <div className="space-y-6">
      {step === 'order' ? (
        <OrderWorkspace
          title={cfg.title}
          subtitle={itemCount === 0 ? 'No items in order' : `${itemCount} item${itemCount === 1 ? '' : 's'} in order`}
          onBack={() => navigate(cfg.backPath)}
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
          subtitle={`${cfg.title} · ${itemCount} item${itemCount === 1 ? '' : 's'}`}
          onBack={() => setStep('order')}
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
          onSettle={canSettle ? () => setShowPayment(true) : undefined}
          disabled={saving}
          secondaryLabel="Send to Kitchen (pay later)"
          onSecondary={sendToKitchen}
        />
      )}

      <PaymentModal
        open={showPayment}
        onOpenChange={setShowPayment}
        total={total}
        onConfirm={confirmPayment}
        busy={saving}
      />
    </div>
  );
};

export default CounterOrderView;
