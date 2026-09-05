import React from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { IndianRupee, Smartphone, CreditCard } from 'lucide-react';

const PAYMENT_METHODS = [
  { value: 'CASH', label: 'Cash', icon: IndianRupee },
  { value: 'UPI', label: 'UPI', icon: Smartphone },
  { value: 'CARD', label: 'Card', icon: CreditCard },
];

const SettlePanel = ({
  customerName, setCustomerName,
  customerPhone, setCustomerPhone,
  discountType, setDiscountType,
  discountValue, setDiscountValue,
  paymentMethod, setPaymentMethod,
  subtotal, discountAmount, taxAmount, taxRate, total,
  settings,
  onSettle,
  disabled,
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

      <div>
        <Label className="text-base font-medium">Payment Method</Label>
        <RadioGroup value={paymentMethod} onValueChange={setPaymentMethod} className="mt-2 space-y-2">
          {PAYMENT_METHODS.map((method) => {
            const Icon = method.icon;
            const isActive = paymentMethod === method.value;
            return (
              <Label
                key={method.value}
                htmlFor={`pay-${method.value}`}
                className={`flex items-center space-x-3 p-3 rounded-lg border cursor-pointer transition-all
                  ${settings.darkMode ? 'border-gray-700 hover:bg-gray-700/50' : 'border-gray-200 hover:bg-gray-100/70'}
                  ${isActive ? (settings.darkMode ? 'bg-gray-700 border-primary ring-1 ring-primary' : 'bg-primary/10 border-primary ring-1 ring-primary') : ''}`}
              >
                <RadioGroupItem value={method.value} id={`pay-${method.value}`} className="sr-only" />
                <Icon className={`w-5 h-5 ${isActive ? 'text-primary' : (settings.darkMode ? 'text-gray-300' : 'text-gray-600')}`} />
                <span className={`font-medium ${isActive ? (settings.darkMode ? 'text-primary-foreground' : 'text-primary') : ''}`}>{method.label}</span>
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
          <span>Tax ({(taxRate * 100).toFixed(0)}%)</span>
          <span>{settings.currency.symbol}{taxAmount.toFixed(2)}</span>
        </div>
        <div className="flex justify-between font-bold text-lg">
          <span>Total</span>
          <span>{settings.currency.symbol}{total.toFixed(2)}</span>
        </div>
      </div>

      <Button className="w-full" size="lg" onClick={onSettle} disabled={disabled}>
        Settle Bill
      </Button>
    </div>
  );
};

export default SettlePanel;
