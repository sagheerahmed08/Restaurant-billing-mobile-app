import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { KeyRound, Loader2, LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { readEdgeFunctionResult } from '@/lib/edgeFunctionError';
import { tapLight } from '@/lib/haptics';

const PinLockScreen = () => {
  const { staff, unlockPos, signOut } = useAuth();
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleDigit = useCallback((d) => {
    if (busy) return;
    tapLight();
    setError('');
    setPin((prev) => (prev.length >= 6 ? prev : prev + d));
  }, [busy]);

  const handleBackspace = useCallback(() => {
    if (busy) return;
    tapLight();
    setPin((prev) => prev.slice(0, -1));
  }, [busy]);

  const handleVerify = useCallback(async (e) => {
    e?.preventDefault();
    if (busy || pin.length < 4) {
      setError('Enter your 4–6 digit POS PIN.');
      return;
    }
    setBusy(true);
    setError('');
    const { data, error: fnError } = await supabase.functions.invoke('verify-pin', {
      body: { staffId: staff?.id, pin },
    });
    const { payload, errorMessage } = await readEdgeFunctionResult(data, fnError);
    setBusy(false);

    if (fnError || !payload?.ok) {
      setPin('');
      if (payload?.reason === 'locked') {
        setError('Too many wrong PIN attempts. Locked for 15 minutes.');
      } else if (payload?.reason === 'no_pin') {
        setError('No POS PIN set yet. Sign out and set one in Settings → My Account.');
      } else if (typeof payload?.attempts_remaining === 'number') {
        setError(`Incorrect PIN. ${payload.attempts_remaining} attempt(s) left.`);
      } else {
        setError(errorMessage || 'Could not verify PIN right now.');
      }
      return;
    }

    setPin('');
    unlockPos();
  }, [busy, pin, staff?.id, unlockPos]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Enter' && pin.length >= 4) {
        e.preventDefault();
        handleVerify();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleBackspace, handleDigit, handleVerify, pin.length]);

  return (
    <div className="min-h-[100dvh] flex items-center justify-center px-5 bg-[#0C101B] text-[#F8F5F0]">
      <motion.form
        onSubmit={handleVerify}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-xs rounded-3xl p-6 space-y-5 border border-[#FFF4E5]/20 bg-[#141A29] shadow-2xl text-center"
      >
        <div className="w-12 h-12 rounded-2xl bg-[#F5A65B]/15 text-[#F5A65B] flex items-center justify-center mx-auto">
          <KeyRound className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-lg font-semibold">POS Locked</h1>
          <p className="text-xs text-[#F8F5F0]/80 mt-0.5 truncate">
            {staff?.full_name || staff?.email} · {staff?.role}
          </p>
        </div>

        <div className="flex justify-center gap-2.5 py-1" aria-label={`PIN length ${pin.length}`}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className={`w-3.5 h-3.5 rounded-full border transition-colors ${
                i < pin.length ? 'bg-[#F5A65B] border-[#F5A65B]' : 'border-[#FFF4E5]/30 bg-transparent'
              }`}
            />
          ))}
        </div>

        {error && (
          <p role="alert" className="text-xs text-red-100 bg-red-500/20 border border-red-400/35 rounded-xl px-3 py-2">
            {error}
          </p>
        )}

        <div className="grid grid-cols-3 gap-2.5">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => handleDigit(d)}
              className="h-12 rounded-xl bg-white/5 hover:bg-white/10 active:bg-white/15 font-semibold text-base transition-colors"
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            onClick={handleBackspace}
            className="h-12 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-medium"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="h-12 rounded-xl bg-white/5 hover:bg-white/10 active:bg-white/15 font-semibold text-base transition-colors"
          >
            0
          </button>
          <Button
            type="submit"
            disabled={busy || pin.length < 4}
            className="h-12 rounded-xl bg-[#F5A65B] text-[#0C101B] font-semibold text-xs"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Unlock'}
          </Button>
        </div>

        <button
          type="button"
          onClick={signOut}
          className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 text-xs text-[#F8F5F0]/80 hover:text-[#F8F5F0]"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign out &amp; switch account
        </button>
      </motion.form>
    </div>
  );
};

export default PinLockScreen;
