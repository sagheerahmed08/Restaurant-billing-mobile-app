import React, { useEffect, useState } from 'react';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { supabase } from '@/lib/supabase';
import { mapAuthError, parseRateLimitSeconds, validateEmail } from '@/lib/authErrors';
import { tapLight } from '@/lib/haptics';
import OtpCodeInput from './OtpCodeInput';

const NEUTRAL_RESET_NOTICE = "If that email has an account, we've sent a verification code.";

const ForgotPassword = ({ initialEmail = '', onBack }) => {
  const [step, setStep] = useState('email'); // 'email' | 'code'
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [resendLeft, setResendLeft] = useState(0);

  useEffect(() => {
    if (resendLeft <= 0) return undefined;
    const timer = setTimeout(() => setResendLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(timer);
  }, [resendLeft]);

  const sendCode = async (e) => {
    e?.preventDefault();
    if (busy || resendLeft > 0) return;

    const emailErr = validateEmail(email);
    if (emailErr) {
      setError(emailErr);
      return;
    }

    setBusy(true);
    setError('');
    const target = email.trim();
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(target);
    setBusy(false);

    if (resetError) {
      const secs = parseRateLimitSeconds(resetError);
      if (secs > 0) {
        setResendLeft(secs);
        setError(`Too many attempts, try again in ${secs}s.`);
        return;
      }
      const status = Number(resetError.status || 0);
      const code = String(resetError.code || resetError.error_code || '').toLowerCase();
      const msg = String(resetError.message || '').toLowerCase();
      if (status >= 500 || code === 'unexpected_failure' || /error sending|smtp|mail|network|fetch/i.test(msg)) {
        setError(mapAuthError(resetError, { email }));
        return;
      }
      // Avoid leaking whether an email exists on other client responses
    }

    setNotice(NEUTRAL_RESET_NOTICE);
    setResendLeft(60);
    setStep('code');
  };

  const verifyCode = async (tokenValue = code) => {
    const token = String(tokenValue || '').trim();
    if (busy || token.length < 6 || token.length > 8) return;

    setBusy(true);
    setError('');
    const { error: verifyError } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token,
      type: 'recovery',
    });
    setBusy(false);

    if (verifyError) {
      setError(mapAuthError(verifyError, { email }));
    }
    // On success, Supabase emits PASSWORD_RECOVERY / SIGNED_IN and AuthContext
    // routes directly into ResetPassword.
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => { tapLight(); onBack(); }}
          className="min-w-[44px] min-h-[44px] -ml-2 rounded-xl flex items-center justify-center text-[#F8F5F0]/80 hover:text-[#F8F5F0] hover:bg-white/10 transition-colors"
          aria-label="Back to sign in"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <h2 className="text-base font-semibold text-[#F8F5F0]">Reset password</h2>
          <p className="text-xs text-[#F8F5F0]/75">
            {step === 'email' ? 'We’ll email a reset verification code.' : `Enter the code sent to ${email.trim()}`}
          </p>
        </div>
      </div>

      {step === 'email' ? (
        <form onSubmit={sendCode} className="space-y-4" noValidate>
          <div>
            <Label htmlFor="forgot-email" className="text-sm font-medium text-[#F8F5F0]">
              Email
            </Label>
            <input
              id="forgot-email"
              type="email"
              inputMode="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoComplete="username"
              enterKeyHint="send"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError('');
              }}
              placeholder="you@restaurant.com"
              aria-invalid={error ? 'true' : 'false'}
              className="mt-1.5 flex h-12 w-full rounded-xl border border-[#FFF4E5]/25 bg-[#0C101B]/25 backdrop-blur-sm px-3.5 py-2 text-sm text-[#F8F5F0] placeholder:text-[#F8F5F0]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5A65B]"
            />
          </div>

          {error && (
            <p role="alert" className="text-sm text-red-100 bg-red-500/20 border border-red-400/35 rounded-xl px-3.5 py-2.5">
              {error}
            </p>
          )}

          <Button
            type="submit"
            disabled={busy || resendLeft > 0}
            className="w-full h-12 rounded-xl bg-gradient-to-b from-[#F8B671] to-[#F29C47] text-[#0C101B] font-semibold text-sm"
          >
            {busy ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Sending code…
              </>
            ) : resendLeft > 0 ? (
              `Try again in ${resendLeft}s`
            ) : (
              'Send reset code'
            )}
          </Button>
        </form>
      ) : (
        <div className="space-y-4">
          {notice && (
            <p role="status" className="text-xs text-emerald-100 bg-emerald-500/20 border border-emerald-400/35 rounded-xl px-3.5 py-2.5">
              {notice}
            </p>
          )}

          <OtpCodeInput
            value={code}
            onChange={(next) => {
              setCode(next);
              if (error) setError('');
            }}
            onSubmit={verifyCode}
            disabled={busy}
            hasError={Boolean(error)}
          />

          {error && (
            <p role="alert" className="text-sm text-red-100 bg-red-500/20 border border-red-400/35 rounded-xl px-3.5 py-2.5">
              {error}
            </p>
          )}

          <Button
            type="button"
            disabled={busy || code.length < 6 || code.length > 8}
            onClick={() => verifyCode(code)}
            className="w-full h-12 rounded-xl bg-gradient-to-b from-[#F8B671] to-[#F29C47] text-[#0C101B] font-semibold text-sm"
          >
            {busy ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Verifying…
              </>
            ) : (
              'Verify code'
            )}
          </Button>

          <div className="flex items-center justify-between text-xs">
            <button
              type="button"
              disabled={busy || resendLeft > 0}
              onClick={sendCode}
              className="min-h-[44px] px-1 text-[#F5A65B] hover:text-[#F8B671] disabled:opacity-50"
            >
              {resendLeft > 0 ? `Resend code (${resendLeft}s)` : 'Resend code'}
            </button>
            <button
              type="button"
              onClick={() => { setStep('email'); setCode(''); setError(''); setResendLeft(0); }}
              className="min-h-[44px] px-1 text-[#F8F5F0]/80 hover:text-[#F8F5F0]"
            >
              Use a different email
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default ForgotPassword;
