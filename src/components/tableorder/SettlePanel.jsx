import React from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';

// Payment method, tendered amount and change now live in PaymentModal, which
// opens from the button below — this panel only gathers customer and discount.
const SettlePanel = ({
  customerName, setCustomerName,
  customerPhone, setCustomerPhone,
  discountType, setDiscountType,
  discountValue, setDiscountValue,
  subtotal, discountAmount, taxAmount, taxRate, total,
  settings,
  onSettle,
  disabled,
  // Takeaway needs a second exit: send the order to the kitchen without taking
  // payment. Dine-in omits these and renders the single Settle button.
  secondaryLabel,
  onSecondary,
}) => {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <Label htmlFor="customerName">Customer Name</Label>
          <Input id="customerName" value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Optional" className="mt-1" />
        </div>
        <div>
          <Label htmlFor="customerPhone">Customer Phone</Label>
          <Input id="customerPhone" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="For WhatsApp bill" className="mt-1" />
        </div>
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
          <Input
            type="number"
            min="0"
            step="0.01"
            value={discountValue}
            onChange={(e) => setDiscountValue(e.target.value)}
            placeholder="0"
            className="flex-grow"
          />
        </div>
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
          <span>Tax ({(taxRate * 100).toFixed(0)}%)</span>
          <span>{settings.currency.symbol}{taxAmount.toFixed(2)}</span>
        </div>
        <div className="flex justify-between font-bold text-lg">
          <span>Total</span>
          <span>{settings.currency.symbol}{total.toFixed(2)}</span>
        </div>
      </div>

      <div className="space-y-2">
        <Button className="w-full" size="lg" onClick={onSettle} disabled={disabled}>
          Settle Order
        </Button>
        {secondaryLabel && (
          <Button className="w-full" size="lg" variant="outline" onClick={onSecondary} disabled={disabled}>
            {secondaryLabel}
          </Button>
        )}
      </div>
    </div>
  );
};

export default SettlePanel;
