import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { getPasswordStrength, mapAuthError } from '@/lib/authErrors';
import { tapLight } from '@/lib/haptics';

const ResetPassword = () => {
  const { user, completePasswordReset, signOut } = useAuth();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const strength = getPasswordStrength(password);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (password.trim().length < 8) {
      setError('Password must be at least 8 non-space characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }

    setBusy(true);
    setError('');
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) {
      setBusy(false);
      setError(mapAuthError(updateError));
      return;
    }

    // Sign out other devices and notify via Brevo Edge Function (best-effort).
    await supabase.auth.signOut({ scope: 'others' }).catch(() => {});
    await supabase.functions.invoke('send-security-email', {
      body: {
        event: 'password_changed',
        device: navigator.userAgent?.slice(0, 100) || 'Web / Mobile POS',
      },
    }).catch(() => {});

    const done = await completePasswordReset();
    setBusy(false);
    if (done && !done.ok && done.error) {
      setError(done.error);
    }
  };

  const strengthColors = [
    'bg-white/15',
    'bg-red-400',
    'bg-amber-400',
    'bg-lime-400',
    'bg-emerald-400',
  ];

  return (
    <div className="min-h-[100dvh] flex items-center justify-center px-5 py-10 bg-[#0C101B] text-[#F8F5F0]">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-sm rounded-3xl p-6 space-y-5 border border-[#FFF4E5]/20 bg-[#141A29]/85 backdrop-blur-md shadow-2xl"
      >
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#F5A65B]/15 text-[#F5A65B] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold leading-tight">Set a new password</h1>
            <p className="text-xs text-[#F8F5F0]/75 truncate">{user?.email}</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="new-password" className="text-sm font-medium text-[#F8F5F0]">
              New password
            </Label>
            <div className="relative mt-1.5">
              <input
                id="new-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError('');
                }}
                placeholder="At least 8 characters"
                className="flex h-12 w-full rounded-xl border border-[#FFF4E5]/25 bg-[#0C101B]/40 pl-3.5 pr-12 py-2 text-sm text-[#F8F5F0] placeholder:text-[#F8F5F0]/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5A65B]"
              />
              <button
                type="button"
                onClick={() => { tapLight(); setShowPassword((p) => !p); }}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-0.5 top-1/2 -translate-y-1/2 w-11 h-11 rounded-lg flex items-center justify-center text-[#F8F5F0]/70 hover:text-[#F8F5F0]"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {password && (
              <div className="mt-2 space-y-1">
                <div className="grid grid-cols-4 gap-1.5">
                  {[1, 2, 3, 4].map((step) => (
                    <div
                      key={step}
                      className={`h-1 rounded-full transition-colors ${
                        strength.score >= step ? strengthColors[strength.score] : 'bg-white/15'
                      }`}
                    />
                  ))}
                </div>
                <p className="text-xs text-[#F8F5F0]/80">Strength: {strength.label}</p>
              </div>
            )}
          </div>

          <div>
            <Label htmlFor="confirm-password" className="text-sm font-medium text-[#F8F5F0]">
              Confirm password
            </Label>
            <input
              id="confirm-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => {
                setConfirm(e.target.value);
                if (error) setError('');
              }}
              placeholder="Re-enter password"
              className="mt-1.5 flex h-12 w-full rounded-xl border border-[#FFF4E5]/25 bg-[#0C101B]/40 px-3.5 py-2 text-sm text-[#F8F5F0] placeholder:text-[#F8F5F0]/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5A65B]"
            />
          </div>

          {error && (
            <p role="alert" className="text-sm text-red-100 bg-red-500/20 border border-red-400/35 rounded-xl px-3.5 py-2.5">
              {error}
            </p>
          )}

          <Button
            type="submit"
            disabled={busy}
            className="w-full h-12 rounded-xl bg-gradient-to-b from-[#F8B671] to-[#F29C47] text-[#0C101B] font-semibold text-sm"
          >
            {busy ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Saving password…
              </>
            ) : (
              'Save password'
            )}
          </Button>
        </form>

        <button
          type="button"
          onClick={signOut}
          className="w-full min-h-[44px] text-xs text-[#F8F5F0]/75 hover:text-[#F8F5F0] transition-colors"
        >
          Sign out instead
        </button>
      </motion.div>
    </div>
  );
};

export default ResetPassword;
