import React from 'react';
import { motion } from 'motion/react';
import { useToast } from '@/components/ui/use-toast';
import { SwitchIndicator } from '@/components/ui/switch';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { getPaymentMethods } from '@/lib/paymentMethods';
import { tapLight } from '@/lib/haptics';
import BackButton from '@/components/shared/BackButton';

const PaymentMethodSettings = () => {
  const { settings, updateSetting } = useShopSettings();
  const { toast } = useToast();

  const methods = getPaymentMethods(settings.currency);
  const enabled = settings.paymentMethods || {};
  const isMethodOn = (m) => (m.key === 'split' && enabled.split === undefined ? enabled.card !== false : enabled[m.key] !== false);
  const enabledCount = methods.filter(isMethodOn).length;

  const toggle = async (method) => {
    tapLight();
    const next = !isMethodOn(method);
    // At least one method has to stay on or settlement becomes impossible.
    if (!next && enabledCount === 1) {
      toast({
        title: 'Keep one method enabled',
        description: 'At least one payment method must stay available to settle orders.',
        variant: 'destructive',
      });
      return;
    }
    const patch = method.key === 'split' ? { ...enabled, split: next, card: next } : { ...enabled, [method.key]: next };
    const res = await updateSetting('paymentMethods', patch);
    if (res && !res.ok) {
      toast({
        title: 'Could not update payment method',
        description: res.error?.message || (typeof res.error === 'string' ? res.error : 'Please try again.'),
        variant: 'destructive',
      });
      return;
    }
    toast({ title: `${method.label} ${next ? 'enabled' : 'disabled'}` });
  };

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
      <div className="flex items-center gap-3">
        <BackButton fallback="/settings" label="Back to settings" />
        <div>
          <h1 className="text-[26px] font-bold tracking-tight">Payment Methods</h1>
          <p className="text-sm text-muted-foreground">Shown when settling an order</p>
        </div>
      </div>

      <div className="rounded-2xl bg-card border border-border divide-y divide-border">
        {methods.map((method) => {
          const Icon = method.icon;
          const isOn = isMethodOn(method);
          return (
            <motion.button
              key={method.key}
              type="button"
              role="switch"
              aria-checked={isOn}
              onClick={() => toggle(method)}
              className="w-full flex items-center gap-3 p-4 min-h-[44px] text-left"
            >
              <motion.div
                animate={{ scale: isOn ? 1 : 0.94 }}
                transition={{ type: 'spring', stiffness: 450, damping: 28 }}
                className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${isOn ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'}`}
              >
                <Icon className="w-5 h-5" />
              </motion.div>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-sm">{method.label}</p>
                <p className="text-xs text-muted-foreground truncate">{method.description}</p>
              </div>
              <SwitchIndicator checked={isOn} />
            </motion.button>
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
