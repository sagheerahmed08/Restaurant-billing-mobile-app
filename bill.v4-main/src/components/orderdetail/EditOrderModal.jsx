import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { useToast } from '@/components/ui/use-toast';
import { useMenu } from '@/hooks/useMenu';
import { useOrderEdit } from '@/hooks/useOrders';
import MenuItemPicker from '@/components/tableorder/MenuItemPicker';
import { Minus, Plus, Trash2, IndianRupee, Smartphone, CreditCard, Loader2 } from 'lucide-react';

const PAYMENT_METHODS = [
  { value: 'CASH', label: 'Cash', icon: IndianRupee },
  { value: 'UPI', label: 'UPI', icon: Smartphone },
  { value: 'CARD', label: 'Card', icon: CreditCard },
];

const EditOrderModal = ({ order, settings, onClose, onSaved }) => {
  const { toast } = useToast();
  const { menuItems } = useMenu();
  const { updateSettledOrder } = useOrderEdit();

  const [customerName, setCustomerName] = useState(order.customer_name || '');
  const [customerPhone, setCustomerPhone] = useState(order.customer_phone || '');
  const [tableName, setTableName] = useState(order.table_name || '');
  const [paymentMethod, setPaymentMethod] = useState(order.payment_method || 'CASH');
  const [discountType, setDiscountType] = useState(order.discount_type || 'flat');
  const [discountValue, setDiscountValue] = useState(order.discount_value ? String(order.discount_value) : '');
  const [items, setItems] = useState(order.order_items.map((i) => ({ ...i })));
  const [isSaving, setIsSaving] = useState(false);

  const subtotal = items.reduce((sum, i) => sum + i.total_price, 0);
  const discountAmount = discountType === 'percent'
    ? subtotal * ((parseFloat(discountValue) || 0) / 100)
    : Math.min(parseFloat(discountValue) || 0, subtotal);
  const taxableAmount = Math.max(subtotal - discountAmount, 0);
  const taxAmount = taxableAmount * (settings.taxRate || 0);
  const total = taxableAmount + taxAmount;

  const updateQuantity = (index, newQuantity) => {
    if (newQuantity < 1) {
      setItems(items.filter((_, i) => i !== index));
      return;
    }
    setItems(items.map((item, i) => (i === index ? { ...item, quantity: newQuantity, total_price: item.unit_price * newQuantity } : item)));
  };

  const removeItemAt = (index) => setItems(items.filter((_, i) => i !== index));

  const handleAddMenuItem = (menuItem, variant) => {
    const unitPrice = variant ? variant.price : menuItem.price;
    setItems([
      ...items,
      {
        menu_item_id: menuItem.id,
        item_name: menuItem.name,
        variant_name: variant ? variant.name : null,
        unit_price: unitPrice,
        quantity: 1,
        total_price: unitPrice,
      },
    ]);
  };

  const handleSave = async () => {
    if (items.length === 0) {
      toast({ title: 'No Items', description: 'An invoice must have at least one item.', variant: 'destructive' });
      return;
    }
    setIsSaving(true);
    const updated = await updateSettledOrder(order.id, {
      customerName,
      customerPhone,
      tableName,
      paymentMethod,
      discountType,
      discountValue: parseFloat(discountValue) || 0,
      taxRate: settings.taxRate,
      items,
    });
    setIsSaving(false);
    if (updated) {
      toast({ title: 'Invoice Updated', description: `${order.invoice_number} saved.` });
      onSaved(updated);
      onClose();
    }
  };

  return (
    <Dialog open={true} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit Invoice {order.invoice_number}</DialogTitle>
          <DialogDescription>Update customer, items, discount, or payment method.</DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="edit-customer-name">Customer Name</Label>
              <Input id="edit-customer-name" value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Optional" className="mt-1" />
            </div>
            <div>
              <Label htmlFor="edit-customer-phone">Customer Phone</Label>
              <Input id="edit-customer-phone" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="For WhatsApp bill" className="mt-1" />
            </div>
          </div>

          <div>
            <Label htmlFor="edit-table-name">Table</Label>
            <Input id="edit-table-name" value={tableName} onChange={(e) => setTableName(e.target.value)} placeholder="Table name" className="mt-1" />
          </div>

          <div>
            <Label className="text-base font-medium">Items</Label>
            <div className="space-y-2 mt-2">
              {items.length === 0 ? (
                <p className="text-sm text-muted-foreground py-2">No items -- add at least one below.</p>
              ) : (
                items.map((item, index) => (
                  <div
                    key={index}
                    className={`p-3 rounded-lg flex items-center justify-between ${settings.darkMode ? 'bg-gray-700/50' : 'bg-gray-100'}`}
                  >
                    <div className="min-w-0">
                      <p className="font-medium truncate">{item.item_name}{item.variant_name ? ` (${item.variant_name})` : ''}</p>
                      <p className="text-xs text-muted-foreground">
                        {settings.currency.symbol}{item.unit_price.toFixed(2)} x {item.quantity} = {settings.currency.symbol}{item.total_price.toFixed(2)}
                      </p>
                    </div>
                    <div className="flex items-center space-x-1.5 ml-2 shrink-0">
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => updateQuantity(index, item.quantity - 1)}>
                        <Minus className="w-3 h-3" />
                      </Button>
                      <span className="w-6 text-center text-sm font-medium">{item.quantity}</span>
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => updateQuantity(index, item.quantity + 1)}>
                        <Plus className="w-3 h-3" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500" onClick={() => removeItemAt(index)}>
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
            <details className="mt-3">
              <summary className="text-sm text-primary cursor-pointer select-none">+ Add item from menu</summary>
              <div className="mt-3">
                <MenuItemPicker menuItems={menuItems} onAdd={handleAddMenuItem} settings={settings} />
              </div>
            </details>
          </div>

          <div>
            <Label>Discount</Label>
            <div className="flex items-center space-x-2 mt-1">
              <select
                value={discountType}
                onChange={(e) => setDiscountType(e.target.value)}
                className={`p-2 border rounded-lg ${settings.darkMode ? 'bg-gray-700 border-gray-600 text-white' : 'bg-background border-border'}`}
              >
                <option value="flat">{settings.currency.symbol}</option>
                <option value="percent">%</option>
              </select>
              <Input type="number" min="0" step="0.01" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} placeholder="0" className="flex-grow" />
            </div>
          </div>

          <div>
            <Label className="text-base font-medium">Payment Method</Label>
            <RadioGroup value={paymentMethod} onValueChange={setPaymentMethod} className="mt-2 grid grid-cols-3 gap-2">
              {PAYMENT_METHODS.map((method) => {
                const Icon = method.icon;
                const isActive = paymentMethod === method.value;
                return (
                  <Label
                    key={method.value}
                    htmlFor={`edit-pay-${method.value}`}
                    className={`flex flex-col items-center justify-center space-y-1 p-3 rounded-lg border cursor-pointer transition-all
                      ${settings.darkMode ? 'border-gray-700 hover:bg-gray-700/50' : 'border-gray-200 hover:bg-gray-100/70'}
                      ${isActive ? (settings.darkMode ? 'bg-gray-700 border-primary ring-1 ring-primary' : 'bg-primary/10 border-primary ring-1 ring-primary') : ''}`}
                  >
                    <RadioGroupItem value={method.value} id={`edit-pay-${method.value}`} className="sr-only" />
                    <Icon className={`w-5 h-5 ${isActive ? 'text-primary' : (settings.darkMode ? 'text-gray-300' : 'text-gray-600')}`} />
                    <span className="text-sm font-medium">{method.label}</span>
                  </Label>
                );
              })}
            </RadioGroup>
          </div>

          <div className="border-t pt-4 space-y-2">
            <div className="flex justify-between text-sm">
              <span>Subtotal</span>
              <span>{settings.currency.symbol}{subtotal.toFixed(2)}</span>
            </div>
            {discountAmount > 0 && (
              <div className="flex justify-between text-sm text-green-600">
                <span>Discount</span>
                <span>-{settings.currency.symbol}{discountAmount.toFixed(2)}</span>
              </div>
            )}
            <div className="flex justify-between text-sm">
              <span>Tax ({((settings.taxRate || 0) * 100).toFixed(0)}%)</span>
              <span>{settings.currency.symbol}{taxAmount.toFixed(2)}</span>
            </div>
            <div className="flex justify-between font-bold text-lg">
              <span>Total</span>
              <span>{settings.currency.symbol}{total.toFixed(2)}</span>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={isSaving}>Cancel</Button>
          <Button type="button" onClick={handleSave} disabled={isSaving}>
            {isSaving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
            Save Changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default EditOrderModal;
