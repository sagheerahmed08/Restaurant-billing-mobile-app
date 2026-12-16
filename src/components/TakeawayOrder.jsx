import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ShoppingBag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useMenu } from '@/hooks/useMenu';
import { useTakeawayOrder } from '@/hooks/useOrders';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { useToast } from '@/components/ui/use-toast';
import OrderWorkspace from '@/components/order/OrderWorkspace';
import PaymentWorkspace from '@/components/order/PaymentWorkspace';
import PaymentModal from '@/components/PaymentModal';
import SettledBill from '@/components/order/SettledBill';

// Same menu item at a different variant is a separate line, matching how the
// dine-in order stores its rows.
const lineId = (menuItem, variant) => `${menuItem.id}__${variant?.name || ''}`;

const TakeawayOrder = () => {
  const navigate = useNavigate();
  const { menuItems } = useMenu();
  const { settings } = useShopSettings();
  const { toast } = useToast();
  const { createOrder } = useTakeawayOrder();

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
        return current.map((line) => line.id === id
          ? { ...line, quantity: line.quantity + 1, total_price: line.unit_price * (line.quantity + 1) }
          : line);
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
    setItems((current) => current.map((line) => line.id === id
      ? { ...line, quantity, total_price: line.unit_price * quantity }
      : line));
  };

  const removeItem = (id) => setItems((current) => current.filter((line) => line.id !== id));

  const subtotal = items.reduce((sum, line) => sum + line.total_price, 0);
  const discountAmount = discountType === 'percent'
    ? subtotal * ((parseFloat(discountValue) || 0) / 100)
    : Math.min(parseFloat(discountValue) || 0, subtotal);
  const taxableAmount = Math.max(subtotal - discountAmount, 0);
  const taxAmount = taxableAmount * (settings.taxRate || 0);
  const total = taxableAmount + taxAmount;

  // Emptying the cart on the payment step should walk back, as it does on a table.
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
      navigate('/takeaway');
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
      // Show the receipt rather than returning to the queue: a paid takeaway
      // still needs printing or sending, and the order is gone from Active.
      setSettledInvoice(order);
    }
  };

  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  if (settledInvoice) {
    return (
      <SettledBill
        invoice={settledInvoice}
        onDone={() => navigate('/takeaway')}
        doneLabel="Back to Take Away"
      />
    );
  }

  return (
    <div className="space-y-6">
      {step === 'order' ? (
        <OrderWorkspace
          title="Take Away"
          subtitle={itemCount === 0 ? 'No items in order' : `${itemCount} item${itemCount === 1 ? '' : 's'} in order`}
          onBack={() => navigate('/takeaway')}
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
          subtitle={`Take Away · ${itemCount} item${itemCount === 1 ? '' : 's'}`}
          onBack={() => setStep('order')}
          customerName={customerName} setCustomerName={setCustomerName}
          customerPhone={customerPhone} setCustomerPhone={setCustomerPhone}
          discountType={discountType} setDiscountType={setDiscountType}
          discountValue={discountValue} setDiscountValue={setDiscountValue}
          subtotal={subtotal} discountAmount={discountAmount} taxAmount={taxAmount}
          taxRate={settings.taxRate || 0} total={total}
          settings={settings}
          onSettle={() => setShowPayment(true)}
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

export default TakeawayOrder;
