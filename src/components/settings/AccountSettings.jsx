import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ShieldCheck, KeyRound, Lock, Unlink, Loader2, CheckCircle2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import BackButton from '@/components/shared/BackButton';

const AccountSettings = () => {
  const { toast } = useToast();
  const { user, aal, isAal2, isOwner, refreshAal, lockPos } = useAuth();

  const [identities, setIdentities] = useState([]);
  const [factors, setFactors] = useState([]);
  const [enrolling, setEnrolling] = useState(null); // { id, totp: { qr_code, secret } }
  const [totpCode, setTotpCode] = useState('');
  const [verifyFactorId, setVerifyFactorId] = useState('');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);

  const loadSecurityState = useCallback(async () => {
    const [{ data: idData }, { data: mfaData }] = await Promise.all([
      supabase.auth.getUserIdentities(),
      supabase.auth.mfa.listFactors(),
    ]);
    setIdentities(idData?.identities || []);
    const totpList = mfaData?.totp || [];
    setFactors(totpList);
    const verified = totpList.find((f) => f.status === 'verified');
    if (verified) setVerifyFactorId(verified.id);
  }, []);

  useEffect(() => {
    loadSecurityState();
  }, [loadSecurityState]);

  const handleUnlink = async (identity) => {
    if (identities.length <= 1) {
      toast({
        title: 'Cannot unlink',
        description: 'Keep at least one sign-in method on your account.',
        variant: 'destructive',
      });
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.unlinkIdentity(identity);
    setBusy(false);
    if (error) {
      toast({ title: 'Could not unlink', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: 'Method unlinked' });
    loadSecurityState();
  };

  const startMfaEnroll = async () => {
    setBusy(true);
    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: 'Digitize Authenticator',
    });
    setBusy(false);
    if (error) {
      toast({ title: 'MFA setup failed', description: error.message, variant: 'destructive' });
      return;
    }
    setEnrolling(data);
    setVerifyFactorId(data.id);
    setTotpCode('');
  };

  const verifyMfa = async (e) => {
    e.preventDefault();
    const targetId = enrolling?.id || verifyFactorId;
    if (!targetId || totpCode.trim().length !== 6) return;

    setBusy(true);
    const { data: challenge, error: chErr } = await supabase.auth.mfa.challenge({ factorId: targetId });
    if (chErr) {
      setBusy(false);
      toast({ title: 'Challenge failed', description: chErr.message, variant: 'destructive' });
      return;
    }
    const { error: verErr } = await supabase.auth.mfa.verify({
      factorId: targetId,
      challengeId: challenge.id,
      code: totpCode.trim(),
    });
    setBusy(false);
    if (verErr) {
      toast({ title: 'Invalid code', description: verErr.message, variant: 'destructive' });
      return;
    }
    setEnrolling(null);
    setTotpCode('');
    await refreshAal();
    await loadSecurityState();
    toast({ title: 'Two-factor verified', description: 'Your session is now AAL2 verified.' });
  };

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
    toast({ title: 'POS PIN saved', description: 'You can now lock and unlock this shared device with your PIN.' });
  };

  const verifiedFactors = factors.filter((f) => f.status === 'verified');

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
      <div className="flex items-center gap-3">
        <BackButton fallback="/settings" label="Back to settings" />
        <div className="min-w-0">
          <h1 className="text-[26px] font-bold tracking-tight truncate">My Account</h1>
          <p className="text-sm text-muted-foreground truncate">{user?.email}</p>
        </div>
      </div>

      {/* Linked sign-in methods */}
      <div className="rounded-2xl bg-card border border-border p-4 space-y-3">
        <h2 className="font-semibold text-sm">Linked sign-in methods</h2>
        <div className="divide-y divide-border">
          {identities.map((idn) => (
            <div key={idn.id} className="py-2.5 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium capitalize">{idn.provider}</p>
                <p className="text-xs text-muted-foreground">{idn.identity_data?.email || user?.email}</p>
              </div>
              {idn.provider === 'google' && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy || identities.length <= 1}
                  onClick={() => handleUnlink(idn)}
                  className="h-9 rounded-xl text-xs"
                >
                  <Unlink className="w-3.5 h-3.5 mr-1.5" />
                  Unlink
                </Button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* TOTP MFA */}
      <div className="rounded-2xl bg-card border border-border p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-primary shrink-0" />
            <div>
              <h2 className="font-semibold text-sm">Two-factor authentication (TOTP)</h2>
              <p className="text-xs text-muted-foreground">
                Session level: <span className="font-mono font-semibold uppercase">{aal}</span>
                {isOwner && !isAal2 && ' — AAL2 required for staff & invoice edits'}
              </p>
            </div>
          </div>
          {isAal2 && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-4 h-4" />
              Verified
            </span>
          )}
        </div>

        {enrolling && (
          <div className="rounded-xl border border-border bg-muted/40 p-3 space-y-3">
            <p className="text-xs text-muted-foreground">
              Scan this QR code in Google Authenticator or 1Password, then enter the 6-digit code below.
            </p>
            {enrolling.totp?.qr_code && (
              <img
                src={enrolling.totp.qr_code}
                alt="TOTP QR Code"
                className="w-40 h-40 mx-auto rounded-lg bg-white p-2"
              />
            )}
            <p className="text-[11px] font-mono text-center break-all text-muted-foreground">
              Secret: {enrolling.totp?.secret}
            </p>
          </div>
        )}

        {(enrolling || (verifiedFactors.length > 0 && !isAal2)) ? (
          <form onSubmit={verifyMfa} className="flex gap-2">
            <Input
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric"
              placeholder="6-digit code"
              className="h-11 rounded-xl font-mono"
            />
            <Button type="submit" disabled={busy || totpCode.length !== 6} className="h-11 rounded-xl px-4">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Verify'}
            </Button>
          </form>
        ) : verifiedFactors.length === 0 ? (
          <Button variant="outline" onClick={startMfaEnroll} disabled={busy} className="h-11 rounded-xl text-xs">
            Enable authenticator app
          </Button>
        ) : null}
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
        <Button variant="outline" onClick={lockPos} className="w-full h-11 rounded-xl text-xs">
          <Lock className="w-3.5 h-3.5 mr-1.5" />
          Lock POS screen now
        </Button>
      </div>
    </motion.div>
  );
};

export default AccountSettings;
