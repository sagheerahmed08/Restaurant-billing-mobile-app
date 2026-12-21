import React, { useId, useMemo, useState } from 'react';
import TabHighlight from '@/components/ui/tab-highlight';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/use-toast';
import { useMenu } from '@/hooks/useMenu';
import { useOrderEdit } from '@/hooks/useOrders';
import { getEnabledPaymentMethods } from '@/lib/paymentMethods';
import { computeOrderTotals } from '@/lib/orderTotals';
import MenuItemPicker from '@/components/tableorder/MenuItemPicker';
import {
  Minus, Plus, Trash2, Loader2,
  User, ShoppingCart, Percent, Wallet, ChevronDown,
} from 'lucide-react';

const EditOrderModal = ({ order, settings, onClose, onSaved }) => {
  const { toast } = useToast();
  const { menuItems } = useMenu();
  const { updateSettledOrder } = useOrderEdit();

  const paymentMethods = useMemo(
    () => getEnabledPaymentMethods(settings.currency, settings.paymentMethods, order.payment_method),
    [settings.currency, settings.paymentMethods, order.payment_method],
  );

  const [customerName, setCustomerName] = useState(order.customer_name || '');
  const [customerPhone, setCustomerPhone] = useState(order.customer_phone || '');
  const [paymentMethod, setPaymentMethod] = useState(order.payment_method || 'CASH');
  const [discountType, setDiscountType] = useState(order.discount_type || 'flat');
  const groupId = useId();
  const discountTabId = `edit-discount-${groupId}`;
  const paymentTabId = `edit-payment-${groupId}`;
  const [discountValue, setDiscountValue] = useState(order.discount_value ? String(order.discount_value) : '');
  const [items, setItems] = useState(order.order_items.map((i) => ({ ...i })));
  const [isSaving, setIsSaving] = useState(false);
  const [showPicker, setShowPicker] = useState(false);

  const symbol = settings.currency.symbol;
  const { subtotal, discountAmount, taxAmount, totalAmount: total } = computeOrderTotals(items, {
    discountType,
    discountValue,
    taxRate: settings.taxRate,
  });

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
      tableName: null,
      paymentMethod,
      discountType,
      discountValue: parseFloat(discountValue) || 0,
      taxRate: settings.taxRate,
      items,
      previousAmountReceived: order.amount_received,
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
      {/*
        max-w-[calc(100vw-1.5rem)] so the sheet can never be wider than the
        screen: the base dialog is w-full, and a long item name used to push it
        past the viewport, cutting off the close button.
      */}
      <DialogContent className="sm:max-w-lg max-w-[calc(100vw-1.5rem)] max-h-[88vh] overflow-y-auto overflow-x-hidden rounded-2xl p-4">
        <DialogHeader className="pr-6 min-w-0">
          <DialogTitle className="text-lg">Edit {order.invoice_number}</DialogTitle>
          <DialogDescription className="text-xs">
            Corrections are recorded on the invoice.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 min-w-0">
          <section className="rounded-2xl bg-card border border-border p-3 space-y-3 min-w-0">
            <div className="flex items-center gap-2">
              <User className="w-4 h-4 text-primary" />
              <h3 className="text-sm font-bold">Customer</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="min-w-0">
                <Label htmlFor="edit-customer-name" className="text-xs">Name</Label>
                <Input id="edit-customer-name" value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Walk-in customer" className="mt-1 h-10 rounded-xl" />
              </div>
              <div className="min-w-0">
                <Label htmlFor="edit-customer-phone" className="text-xs">Phone</Label>
                <Input id="edit-customer-phone" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="For WhatsApp bill" inputMode="tel" className="mt-1 h-10 rounded-xl" />
              </div>
            </div>
          </section>

          <section className="rounded-2xl bg-card border border-border p-3 space-y-2">
            <div className="flex items-center gap-2">
              <ShoppingCart className="w-4 h-4 text-primary" />
              <h3 className="text-sm font-bold">Items</h3>
              <span className="text-xs text-muted-foreground ml-auto tabular-nums">
                {items.reduce((sum, i) => sum + i.quantity, 0)} total
              </span>
            </div>

            {items.length === 0 ? (
              <p className="text-sm text-muted-foreground py-2">No items — add at least one below.</p>
            ) : (
              <div className="space-y-2">
                {items.map((item, index) => (
                  <div key={index} className="rounded-xl bg-muted/40 border border-border/60 px-3 py-2 flex items-center gap-2">
                    {/* min-w-0 + break-words: a name with no spaces has to wrap
                        rather than widen the row and with it the whole sheet. */}
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-sm [overflow-wrap:anywhere]">
                        {item.item_name}{item.variant_name ? ` (${item.variant_name})` : ''}
                      </p>
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        {symbol}{Number(item.unit_price).toFixed(2)} × {item.quantity} = {symbol}{Number(item.total_price).toFixed(2)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button type="button" onClick={() => updateQuantity(index, item.quantity - 1)} aria-label={`Decrease ${item.item_name}`} className="tap-safe w-9 h-9 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-background active:scale-95 transition">
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-6 text-center text-sm font-bold tabular-nums">{item.quantity}</span>
                      <button type="button" onClick={() => updateQuantity(index, item.quantity + 1)} aria-label={`Increase ${item.item_name}`} className="tap-safe w-9 h-9 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-background active:scale-95 transition">
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" onClick={() => removeItemAt(index)} aria-label={`Remove ${item.item_name}`} className="tap-safe w-9 h-9 rounded-lg flex items-center justify-center text-destructive hover:bg-destructive/10 active:scale-95 transition">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <button
              onClick={() => setShowPicker((v) => !v)}
              aria-expanded={showPicker}
              className="w-full h-10 rounded-xl border border-dashed border-border text-sm font-semibold text-primary flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Add item from menu
              <ChevronDown className={`w-4 h-4 transition-transform ${showPicker ? 'rotate-180' : ''}`} />
            </button>

            {showPicker && (
              <div className="pt-1">
                <MenuItemPicker menuItems={menuItems} onAdd={handleAddMenuItem} settings={settings} />
              </div>
            )}
          </section>

          <section className="rounded-2xl bg-card border border-border p-3 space-y-2">
            <div className="flex items-center gap-2">
              <Percent className="w-4 h-4 text-primary" />
              <h3 className="text-sm font-bold">Discount</h3>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex rounded-xl border border-border overflow-hidden shrink-0">
                {[{ value: 'flat', label: symbol }, { value: 'percent', label: '%' }].map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setDiscountType(option.value)}
                    aria-pressed={discountType === option.value}
                    className={`relative isolate w-10 h-10 text-sm font-bold transition-colors bg-card ${
                      discountType === option.value ? 'text-primary-foreground' : 'text-muted-foreground'
                    }`}
                  >
                    {discountType === option.value && (
                      <TabHighlight layoutId={discountTabId} className="bg-primary" />
                    )}
                    {option.label}
                  </button>
                ))}
              </div>
              <Input
                type="number" min="0" step="0.01" inputMode="decimal"
                value={discountValue}
                onChange={(e) => setDiscountValue(e.target.value)}
                placeholder="0"
                aria-label="Discount amount"
                className="h-10 rounded-xl flex-1 min-w-0 tabular-nums"
              />
            </div>
          </section>

          <section className="rounded-2xl bg-card border border-border p-3 space-y-2">
            <div className="flex items-center gap-2">
              <Wallet className="w-4 h-4 text-primary" />
              <h3 className="text-sm font-bold">Payment Method</h3>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {paymentMethods.map((method) => {
                const Icon = method.icon;
                const active = paymentMethod === method.value;
                return (
                  <button
                    key={method.value}
                    type="button"
                    onClick={() => setPaymentMethod(method.value)}
                    aria-pressed={active}
                    className={`relative isolate flex flex-col items-center gap-1 py-2.5 rounded-xl border transition-colors min-h-[44px] ${
                      active ? 'border-transparent text-primary' : 'border-border text-muted-foreground'
                    }`}
                  >
                    {active && (
                      <TabHighlight
                        layoutId={paymentTabId}
                        className="-inset-px rounded-xl border border-primary bg-primary/10 ring-1 ring-primary"
                      />
                    )}
                    <Icon className="w-4 h-4" />
                    <span className="text-xs font-semibold">{method.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="rounded-2xl bg-card border border-border p-3 space-y-1.5 text-sm tabular-nums">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Subtotal</span>
              <span>{symbol}{subtotal.toFixed(2)}</span>
            </div>
            {discountAmount > 0 && (
              <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                <span>Discount</span>
                <span>-{symbol}{discountAmount.toFixed(2)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-muted-foreground">Tax ({((settings.taxRate || 0) * 100).toFixed(0)}%)</span>
              <span>{symbol}{taxAmount.toFixed(2)}</span>
            </div>
            <div className="flex justify-between items-baseline pt-2 border-t border-border">
              <span className="font-bold">Total</span>
              <span className="text-xl font-bold">{symbol}{total.toFixed(2)}</span>
            </div>
          </section>
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="outline" className="h-11 rounded-xl" onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button type="button" className="h-11 rounded-xl" onClick={handleSave} disabled={isSaving}>
            {isSaving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
            Save Changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default EditOrderModal;
