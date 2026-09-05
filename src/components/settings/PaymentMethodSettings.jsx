import React from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, IndianRupee, Smartphone, CreditCard } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { useShopSettings } from '@/contexts/ShopSettingsContext';

const METHODS = [
  { key: 'cash', label: 'Cash', description: 'Accept cash and calculate change', icon: IndianRupee },
  { key: 'upi', label: 'UPI', description: 'Accept UPI / QR payments', icon: Smartphone },
  { key: 'card', label: 'Card', description: 'Accept debit and credit cards', icon: CreditCard },
];

const PaymentMethodSettings = () => {
  const navigate = useNavigate();
  const { settings, updateSetting } = useShopSettings();
  const { toast } = useToast();

  const enabled = settings.paymentMethods || {};
  const enabledCount = METHODS.filter((m) => enabled[m.key] !== false).length;

  const toggle = (method) => {
    const next = enabled[method.key] === false;
    // At least one method has to stay on or settlement becomes impossible.
    if (!next && enabledCount === 1) {
      toast({
        title: 'Keep one method enabled',
        description: 'At least one payment method must stay available to settle orders.',
        variant: 'destructive',
      });
      return;
    }
    updateSetting('paymentMethods', { ...enabled, [method.key]: next });
    toast({ title: `${method.label} ${next ? 'enabled' : 'disabled'}` });
  };

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
      <div className="flex items-center gap-3">
        <button onClick={() => navigate('/settings')} aria-label="Back to settings" className="w-10 h-10 rounded-full bg-card border border-border flex items-center justify-center shadow-sm">
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <h1 className="text-[26px] font-bold tracking-tight">Payment Methods</h1>
          <p className="text-sm text-muted-foreground">Shown when settling an order</p>
        </div>
      </div>

      <div className="rounded-2xl bg-card border border-border divide-y divide-border">
        {METHODS.map((method) => {
          const Icon = method.icon;
          const isOn = enabled[method.key] !== false;
          return (
            <button
              key={method.key}
              onClick={() => toggle(method)}
              aria-pressed={isOn}
              className="w-full flex items-center gap-3 p-4 min-h-[44px] text-left"
            >
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${isOn ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'}`}>
                <Icon className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-sm">{method.label}</p>
                <p className="text-xs text-muted-foreground truncate">{method.description}</p>
              </div>
              <span className={`w-12 h-7 rounded-full p-1 shrink-0 transition-colors ${isOn ? 'bg-primary' : 'bg-muted'}`}>
                <span className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${isOn ? 'translate-x-5' : ''}`} />
              </span>
            </button>
          );
        })}
      </div>

      <p className="text-xs text-muted-foreground px-1">
        Disabled methods are hidden from the Settle Order screen. Invoices already settled with a disabled
        method keep their original payment record.
      </p>
    </motion.div>
  );
};

export default PaymentMethodSettings;
