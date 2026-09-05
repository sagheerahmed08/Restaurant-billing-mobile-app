import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ShoppingBag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useMenu } from '@/hooks/useMenu';
import { useTakeawayOrder } from '@/hooks/useOrders';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { useToast } from '@/components/ui/use-toast';
import MenuItemPicker from '@/components/tableorder/MenuItemPicker';
import OrderItemsList from '@/components/tableorder/OrderItemsList';
import SettlePanel from '@/components/tableorder/SettlePanel';
import PaymentModal from '@/components/PaymentModal';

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
      navigate('/takeaway');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => (step === 'payment' ? setStep('order') : navigate('/takeaway'))}
          aria-label={step === 'payment' ? 'Back to order' : 'Back to takeaway'}
        >
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <div>
          <h1 className="text-2xl font-bold">New Takeaway</h1>
          <p className="text-sm text-muted-foreground">
            {step === 'payment'
              ? 'Payment'
              : (items.length === 0 ? 'No items yet' : `${items.length} item${items.length > 1 ? 's' : ''} in order`)}
          </p>
        </div>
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
                <ShoppingBag className="w-10 h-10 mx-auto mb-3 opacity-40" />
                <p>No items yet</p>
              </div>
            ) : (
              <>
                <OrderItemsList
                  items={items}
                  updateItemQuantity={updateItemQuantity}
                  removeItem={removeItem}
                  settings={settings}
                />
                <Button className="w-full" size="lg" onClick={() => setStep('payment')}>
                  Next: Payment <ArrowRight className="w-4 h-4 ml-2" />
                </Button>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className={`max-w-lg mx-auto ${settings.darkMode ? 'neumorphism-dark' : 'neumorphism'} rounded-xl p-6`}>
          <h2 className="text-lg font-bold mb-4">Customer &amp; Payment</h2>
          <SettlePanel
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
        </div>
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
