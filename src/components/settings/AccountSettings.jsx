import React, { useId, useState } from 'react';
import TabHighlight from '@/components/ui/tab-highlight';
import { motion } from 'motion/react';
import { KeyRound, Lock } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import BackButton from '@/components/shared/BackButton';

const AccountSettings = () => {
  const { toast } = useToast();
  const { user, hasPosPin, posIdleMinutes, setPosIdleMinutes, retryStaffLoad, lockPos } = useAuth();
  const idleTabId = `idle-lock-${useId()}`;

  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);

  const savePin = async (e) => {
    e.preventDefault();
    if (!/^\d{4,6}$/.test(pin)) {
      toast({ title: 'Invalid PIN', description: 'Enter a 4 to 6 digit numeric PIN.', variant: 'destructive' });
      return;
    }
    setBusy(true);
    const { error } = await supabase.rpc('set_own_pos_pin', { p_pin: pin });
    setBusy(false);
    if (error) {
      toast({ title: 'Could not save PIN', description: error.message, variant: 'destructive' });
      return;
    }
    setPin('');
    await retryStaffLoad?.();
    toast({ title: 'POS PIN saved', description: 'You can now lock and unlock this shared device with your PIN.' });
  };

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
      <div className="flex items-center gap-3">
        <BackButton fallback="/settings" label="Back to settings" />
        <div className="min-w-0">
          <h1 className="text-[26px] font-bold tracking-tight truncate">My Account</h1>
          <p className="text-sm text-muted-foreground truncate">{user?.email}</p>
        </div>
      </div>

      {/* Sign-in details */}
      <div className="rounded-2xl bg-card border border-border p-4 space-y-1">
        <h2 className="font-semibold text-sm">Sign-in account</h2>
        <p className="text-sm font-medium">Email &amp; Password / Email code</p>
        <p className="text-xs text-muted-foreground">{user?.email}</p>
      </div>

      {/* Shared-device POS PIN */}
      <div className="rounded-2xl bg-card border border-border p-4 space-y-3">
        <div className="flex items-center gap-2.5">
          <KeyRound className="w-5 h-5 text-primary shrink-0" />
          <div>
            <h2 className="font-semibold text-sm">Shared-device POS PIN</h2>
            <p className="text-xs text-muted-foreground">Lock the register between shifts without signing out.</p>
          </div>
        </div>
        <form onSubmit={savePin} className="flex gap-2 items-end">
          <div className="flex-1">
            <Label htmlFor="pos-pin" className="text-xs">New 4–6 digit PIN</Label>
            <Input
              id="pos-pin"
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="••••"
              className="mt-1 h-11 rounded-xl font-mono"
            />
          </div>
          <Button type="submit" disabled={busy || pin.length < 4} className="h-11 rounded-xl px-4">
            Save PIN
          </Button>
        </form>

        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium">Auto-lock after inactivity</span>
            {!hasPosPin && <span className="text-muted-foreground">Save a PIN first</span>}
          </div>
          <div className="grid grid-cols-4 gap-2">
            {[
              { value: 0, label: 'Off' },
              { value: 2, label: '2 min' },
              { value: 5, label: '5 min' },
              { value: 15, label: '15 min' },
            ].map((opt) => (
              <button
                key={opt.value}
                type="button"
                disabled={!hasPosPin}
                onClick={() => {
                  setPosIdleMinutes(opt.value);
                  toast({
                    title: opt.value === 0 ? 'Auto-lock disabled' : `Auto-lock set to ${opt.label}`,
                  });
                }}
                aria-pressed={posIdleMinutes === opt.value}
                className={`relative isolate min-h-[40px] rounded-xl border text-xs font-semibold transition-colors disabled:opacity-50 ${
                  posIdleMinutes === opt.value
                    ? 'border-transparent text-primary'
                    : 'border-border text-muted-foreground'
                }`}
              >
                {posIdleMinutes === opt.value && (
                  <TabHighlight layoutId={idleTabId} className="-inset-px rounded-xl border border-primary bg-primary/10" />
                )}
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <Button
          variant="outline"
          disabled={!hasPosPin}
          onClick={lockPos}
          className="w-full h-11 rounded-xl text-xs"
        >
          <Lock className="w-4 h-4 mr-2" />
          Lock POS now
        </Button>
      </div>
    </motion.div>
  );
};

export default AccountSettings;
