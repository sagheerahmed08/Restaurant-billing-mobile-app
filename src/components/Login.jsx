import React, { useEffect, useRef, useState } from 'react';
import * as Checkbox from '@radix-ui/react-checkbox';
import { AnimatePresence, motion } from 'motion/react';
import { UtensilsCrossed, Loader2, Eye, EyeOff, ArrowRight, WifiOff, Check } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { Network } from '@capacitor/network';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/contexts/AuthContext';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { supabase } from '@/lib/supabase';
import { rememberManager } from '@/lib/rememberStorage';
import { tapLight } from '@/lib/haptics';
import { mapAuthError, parseRateLimitSeconds, validateEmail } from '@/lib/authErrors';
import GoogleIcon from '@/components/icons/GoogleIcon';
import OtpCodeInput from '@/components/auth/OtpCodeInput';
import ForgotPassword from '@/components/auth/ForgotPassword';

const LANDSCAPE_QUERY = '(min-width: 768px), (orientation: landscape)';

const generateNoncePair = async () => {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const rawNonce = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawNonce));
  const hashedNonce = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return { rawNonce, hashedNonce };
};

const shouldSkipBackdropVideo = () => {
  if (typeof navigator === 'undefined') return false;
  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (!conn) return false;
  if (conn.saveData) return true;
  return conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g';
};

const Login = () => {
  const { signIn, sessionNotice, clearSessionNotice } = useAuth();
  const { settings } = useShopSettings();

  const [mode, setMode] = useState('password'); // 'password' | 'otp' | 'forgot'
  const [otpStep, setOtpStep] = useState('email'); // 'email' | 'code'
  const [rememberMe, setRememberMe] = useState(() => rememberManager.isRemembered());
  const [email, setEmail] = useState(() => rememberManager.getLastEmail());
  const [password, setPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [emailFieldError, setEmailFieldError] = useState('');
  const [passwordFieldError, setPasswordFieldError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [errorNonce, setErrorNonce] = useState(0);
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const [resendLeft, setResendLeft] = useState(0);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));

  const [reduceMotion, setReduceMotion] = useState(false);
  const [isLandscape, setIsLandscape] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia(LANDSCAPE_QUERY).matches
      : false,
  );
  const [videoMountAllowed, setVideoMountAllowed] = useState(false);
  const [videoReady, setVideoReady] = useState(false);

  const emailInputRef = useRef(null);
  const passwordInputRef = useRef(null);

  useEffect(() => {
    emailInputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (sessionNotice) {
      setNotice(sessionNotice);
    }
  }, [sessionNotice]);

  useEffect(() => {
    const mqMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (mqMotion) {
      setReduceMotion(mqMotion.matches);
      const onMotionChange = (e) => setReduceMotion(e.matches);
      mqMotion.addEventListener?.('change', onMotionChange);
      return () => mqMotion.removeEventListener?.('change', onMotionChange);
    }
  }, []);

  useEffect(() => {
    const mqLayout = window.matchMedia?.(LANDSCAPE_QUERY);
    if (!mqLayout) return undefined;
    setIsLandscape(mqLayout.matches);
    const onLayoutChange = (e) => {
      setVideoReady(false);
      setIsLandscape(e.matches);
    };
    mqLayout.addEventListener?.('change', onLayoutChange);
    return () => mqLayout.removeEventListener?.('change', onLayoutChange);
  }, []);

  // Lazy-load backdrop video after first paint so login stays interactive in <2s
  useEffect(() => {
    if (reduceMotion || shouldSkipBackdropVideo()) return undefined;
    let timer;
    const raf = requestAnimationFrame(() => {
      timer = setTimeout(() => setVideoMountAllowed(true), 120);
    });
    return () => {
      cancelAnimationFrame(raf);
      if (timer) clearTimeout(timer);
    };
  }, [reduceMotion]);

  // Network status (web + Capacitor)
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    let handle;
    if (Capacitor.isNativePlatform()) {
      Network.getStatus().then((status) => setIsOnline(status.connected)).catch(() => {});
      Network.addListener('networkStatusChange', (status) => setIsOnline(status.connected)).then((h) => {
        handle = h;
      }).catch(() => {});
    }

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      handle?.remove?.();
    };
  }, []);

  useEffect(() => {
    if (cooldownLeft <= 0) return undefined;
    const t = setTimeout(() => setCooldownLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldownLeft]);

  useEffect(() => {
    if (resendLeft <= 0) return undefined;
    const t = setTimeout(() => setResendLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [resendLeft]);

  const baseUrl = import.meta.env.BASE_URL || './';
  const mediaVariant = isLandscape ? 'landscape' : 'portrait';
  const posterSrc = `${baseUrl}login-bg-${mediaVariant}-poster.jpg`;
  const videoSrc = `${baseUrl}login-bg-${mediaVariant}.mp4`;

  const triggerError = (msg) => {
    setError(msg);
    setErrorNonce((n) => n + 1);
  };

  const scrollFieldIntoView = (e) => {
    e.target?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  };

  const persistRememberPreference = (targetEmail = email) => {
    rememberManager.setRememberMe(rememberMe);
    rememberManager.setLastEmail(targetEmail, rememberMe);
  };

  const handleRememberChange = (checked) => {
    setRememberMe(checked);
    rememberManager.setRememberMe(checked);
  };

  const handlePasswordSubmit = async (event) => {
    event.preventDefault();
    if (busy || cooldownLeft > 0) return;

    clearSessionNotice?.();
    setNotice('');
    setError('');

    const emailErr = validateEmail(email);
    const pwdErr = !password ? 'Enter your password.' : '';
    setEmailFieldError(emailErr);
    setPasswordFieldError(pwdErr);

    if (emailErr) {
      triggerError(emailErr);
      emailInputRef.current?.focus();
      return;
    }
    if (pwdErr) {
      triggerError(pwdErr);
      passwordInputRef.current?.focus();
      return;
    }

    persistRememberPreference(email);
    setBusy(true);
    const failure = await signIn(email, password);
    setBusy(false);

    if (failure) {
      const secs = parseRateLimitSeconds(failure);
      if (secs > 0) setCooldownLeft(secs);
      triggerError(mapAuthError(failure, { email, shopName: settings.shopName }));
    }
  };

  const handleSendOtp = async (event) => {
    event?.preventDefault();
    if (busy || resendLeft > 0) return;

    clearSessionNotice?.();
    setNotice('');
    setError('');

    const emailErr = validateEmail(email);
    setEmailFieldError(emailErr);
    if (emailErr) {
      triggerError(emailErr);
      emailInputRef.current?.focus();
      return;
    }

    persistRememberPreference(email);
    setBusy(true);
    const { error: otpError } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: false },
    });
    setBusy(false);

    if (otpError) {
      const secs = parseRateLimitSeconds(otpError);
      if (secs > 0) setResendLeft(secs);
      triggerError(mapAuthError(otpError, { email, shopName: settings.shopName }));
      return;
    }

    setResendLeft(60);
    setOtpStep('code');
    setNotice(`Sent a 6-digit sign-in code to ${email.trim()}.`);
  };

  const handleVerifyOtp = async (tokenValue = otpCode) => {
    const token = String(tokenValue || '').trim();
    if (busy || token.length !== 6) return;

    persistRememberPreference(email);
    setBusy(true);
    setError('');
    const { error: verifyError } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token,
      type: 'email',
    });
    setBusy(false);

    if (verifyError) {
      triggerError(mapAuthError(verifyError, { email, shopName: settings.shopName }));
    }
  };

  const handleGoogleSignIn = async () => {
    if (busy || googleBusy) return;
    tapLight();
    clearSessionNotice?.();
    setError('');
    setNotice('');
    persistRememberPreference(email);
    setGoogleBusy(true);

    try {
      if (Capacitor.isNativePlatform()) {
        const socialPlugin = window.Capacitor?.Plugins?.SocialLogin;
        if (!socialPlugin) {
          setGoogleBusy(false);
          triggerError('Native Google sign-in is not configured on this Android build yet. Use Password or Email code.');
          return;
        }
        const { rawNonce, hashedNonce } = await generateNoncePair();
        const res = await socialPlugin.login({
          provider: 'google',
          options: { nonce: hashedNonce },
        });
        const idToken = res?.result?.idToken;
        if (!idToken) {
          setGoogleBusy(false);
          triggerError('Google sign-in was cancelled.');
          return;
        }
        const { error: idTokenError } = await supabase.auth.signInWithIdToken({
          provider: 'google',
          token: idToken,
          nonce: rawNonce,
        });
        setGoogleBusy(false);
        if (idTokenError) {
          triggerError(mapAuthError(idTokenError, { provider: 'google', email, shopName: settings.shopName }));
        }
        return;
      }

      const callbackUrl = `${window.location.origin}${baseUrl}auth/callback`;
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: callbackUrl },
      });
      if (oauthError) {
        setGoogleBusy(false);
        triggerError(mapAuthError(oauthError, { provider: 'google', shopName: settings.shopName }));
      }
    } catch {
      setGoogleBusy(false);
      triggerError('Google sign-in could not be started.');
    }
  };

  const termsUrl = import.meta.env.VITE_TERMS_URL || 'https://digitize.in/terms';
  const privacyUrl = import.meta.env.VITE_PRIVACY_URL || 'https://digitize.in/privacy';
  const appVersion = import.meta.env.VITE_APP_VERSION || '1.0.0';

  return (
    <div className="relative min-h-screen overflow-hidden flex items-center justify-center px-4 sm:px-5 pt-[calc(env(safe-area-inset-top)+2rem)] pb-[calc(env(safe-area-inset-bottom)+2rem)] bg-[#0C101B] text-[#F8F5F0]">
      {/* Responsive portrait (mobile) / landscape (tablet & web) restaurant backdrop */}
      <div className="absolute inset-0 pointer-events-none select-none overflow-hidden" aria-hidden="true">
        <img
          src={posterSrc}
          alt=""
          className="absolute inset-0 w-full h-full object-cover scale-[1.01]"
        />
        {!reduceMotion && videoMountAllowed && (
          <AnimatePresence mode="wait">
            <motion.video
              key={mediaVariant}
              src={videoSrc}
              poster={posterSrc}
              autoPlay
              loop
              muted
              playsInline
              preload="metadata"
              onLoadedData={() => setVideoReady(true)}
              onCanPlay={() => setVideoReady(true)}
              initial={{ opacity: 0 }}
              animate={{ opacity: videoReady ? 1 : 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.45, ease: 'easeOut' }}
              className="absolute inset-0 w-full h-full object-cover"
            />
          </AnimatePresence>
        )}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 42%, rgba(12, 16, 27, 0.36) 0%, rgba(12, 16, 27, 0.78) 100%)',
          }}
        />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className="relative z-10 w-full max-w-sm"
      >
        <div className="text-center mb-6">
          <div className="w-14 h-14 rounded-2xl mx-auto mb-3 flex items-center justify-center border border-[#FFF4E5]/25 bg-[#0C101B]/55 backdrop-blur-md text-[#F5A65B] shadow-[0_10px_28px_-8px_rgba(0,0,0,0.6)]">
            <UtensilsCrossed className="w-6 h-6" strokeWidth={1.9} />
          </div>
          <h1 className="text-[28px] font-semibold tracking-[-0.025em] leading-tight text-[#F8F5F0] drop-shadow-sm">
            {settings.shopName || 'Digitize'}
          </h1>
          <p className="text-sm text-[#F8F5F0]/90 mt-1">
            Sign in to take orders
          </p>
        </div>

        <motion.div
          key={errorNonce}
          initial={errorNonce === 0 ? { opacity: 0, y: 14 } : false}
          animate={error ? { opacity: 1, y: 0, x: [0, -6, 6, -4, 4, 0] } : { opacity: 1, y: 0, x: 0 }}
          transition={{ duration: error ? 0.34 : 0.3 }}
          className="glass-sheen rounded-3xl p-5 sm:p-6 space-y-4 border border-[#FFF4E5]/25 bg-[#0C101B]/35 backdrop-blur-md shadow-[0_20px_50px_-15px_rgba(0,0,0,0.65)]"
          style={{ WebkitBackdropFilter: 'blur(12px) saturate(135%)' }}
        >
          {!isOnline && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-500/20 px-3 py-2 text-xs text-amber-100"
            >
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>You’re offline. Connect to the internet to sign in.</span>
            </div>
          )}

          {mode === 'forgot' ? (
            <ForgotPassword
              initialEmail={email}
              onBack={() => { setMode('password'); setError(''); }}
            />
          ) : (
            <>
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={busy || googleBusy || !isOnline}
                className="w-full h-12 rounded-xl bg-white hover:bg-[#F7F7F7] active:bg-[#EFEFEF] text-[#1F1F1F] border border-[#747775]/40 font-medium text-sm flex items-center justify-center gap-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5A65B] disabled:opacity-60"
              >
                {googleBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#1F1F1F]" />
                ) : (
                  <GoogleIcon />
                )}
                <span>Continue with Google</span>
              </button>

              <div className="flex items-center gap-3 text-xs text-[#F8F5F0]/80" aria-hidden="true">
                <div className="h-px flex-1 bg-[#FFF4E5]/20" />
                <span>or</span>
                <div className="h-px flex-1 bg-[#FFF4E5]/20" />
              </div>

              <div
                role="tablist"
                aria-label="Sign in method"
                className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0C101B]/45 border border-[#FFF4E5]/15"
              >
                {[
                  { id: 'password', label: 'Password' },
                  { id: 'otp', label: 'Email code' },
                ].map((tab) => {
                  const selected = mode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => {
                        tapLight();
                        setMode(tab.id);
                        setError('');
                        setNotice('');
                      }}
                      className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5A65B] ${
                        selected
                          ? 'bg-[#F5A65B] text-[#0C101B]'
                          : 'text-[#F8F5F0]/85 hover:text-[#F8F5F0]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {mode === 'password' ? (
                <form onSubmit={handlePasswordSubmit} className="space-y-4" noValidate>
                  <div>
                    <Label htmlFor="email" className="text-sm font-medium text-[#F8F5F0]">
                      Email
                    </Label>
                    <input
                      ref={emailInputRef}
                      id="email"
                      type="email"
                      inputMode="email"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      autoComplete="username"
                      enterKeyHint="next"
                      value={email}
                      onFocus={scrollFieldIntoView}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (emailFieldError) setEmailFieldError('');
                      }}
                      aria-invalid={emailFieldError ? 'true' : 'false'}
                      aria-describedby={emailFieldError ? 'login-email-error' : undefined}
                      className="mt-1.5 flex h-12 w-full rounded-xl border border-[#FFF4E5]/25 bg-[#0C101B]/35 backdrop-blur-sm px-3.5 py-2 text-sm text-[#F8F5F0] placeholder:text-[#F8F5F0]/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5A65B] focus-visible:border-[#F5A65B]/70"
                      placeholder="you@restaurant.com"
                    />
                    {emailFieldError && (
                      <p id="login-email-error" className="mt-1 text-xs text-red-200">
                        {emailFieldError}
                      </p>
                    )}
                  </div>

                  <div>
                    <Label htmlFor="password" className="text-sm font-medium text-[#F8F5F0]">
                      Password
                    </Label>
                    <div className="relative mt-1.5">
                      <input
                        ref={passwordInputRef}
                        id="password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        enterKeyHint="go"
                        value={password}
                        onFocus={scrollFieldIntoView}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          if (passwordFieldError) setPasswordFieldError('');
                        }}
                        aria-invalid={passwordFieldError ? 'true' : 'false'}
                        aria-describedby={passwordFieldError ? 'login-password-error' : undefined}
                        className="flex h-12 w-full rounded-xl border border-[#FFF4E5]/25 bg-[#0C101B]/35 backdrop-blur-sm pl-3.5 pr-12 py-2 text-sm text-[#F8F5F0] placeholder:text-[#F8F5F0]/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5A65B] focus-visible:border-[#F5A65B]/70"
                        placeholder="Enter password"
                      />
                      <button
                        type="button"
                        onClick={() => { tapLight(); setShowPassword((prev) => !prev); }}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-0.5 top-1/2 -translate-y-1/2 w-11 h-11 rounded-lg flex items-center justify-center text-[#F8F5F0]/80 hover:text-[#F8F5F0] hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5A65B]"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    {passwordFieldError && (
                      <p id="login-password-error" className="mt-1 text-xs text-red-200">
                        {passwordFieldError}
                      </p>
                    )}

                    <div className="flex items-center justify-between gap-2 mt-1 flex-nowrap">
                      <div className="flex items-center min-w-0">
                        <Checkbox.Root
                          id="remember-me"
                          checked={rememberMe}
                          onCheckedChange={(checked) => {
                            tapLight();
                            handleRememberChange(checked === true);
                          }}
                          className="relative flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border border-[#FFF4E5]/35 bg-[#0C101B]/25 text-[#0C101B] transition-colors data-[state=checked]:border-[#F5A65B] data-[state=checked]:bg-[#F5A65B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5A65B] focus-visible:ring-offset-0 before:content-[''] before:absolute before:-inset-y-3 before:-inset-x-2"
                        >
                          <Checkbox.Indicator className="flex items-center justify-center text-[#0C101B]">
                            <Check className="h-3.5 w-3.5 stroke-[2.75]" />
                          </Checkbox.Indicator>
                        </Checkbox.Root>
                        <Label
                          htmlFor="remember-me"
                          className="pl-2 min-h-[44px] -my-2 flex items-center text-sm font-normal text-[#F8F5F0]/85 whitespace-nowrap cursor-pointer select-none"
                        >
                          Remember me
                        </Label>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          tapLight();
                          setError('');
                          setNotice('');
                          setMode('forgot');
                        }}
                        disabled={busy}
                        className="min-h-[44px] -my-2 py-2 px-1 text-sm font-medium text-[#F5A65B] hover:underline whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5A65B] rounded-lg disabled:opacity-50"
                      >
                        Forgot password?
                      </button>
                    </div>
                  </div>

                  <AnimatePresence>
                    {notice && (
                      <motion.p
                        key="login-notice"
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        className="text-sm text-emerald-100 bg-emerald-500/20 border border-emerald-400/35 rounded-xl px-3.5 py-2.5"
                        role="status"
                      >
                        {notice}
                      </motion.p>
                    )}
                    {error && (
                      <motion.p
                        key="login-error"
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        className="text-sm text-red-100 bg-red-500/20 border border-red-400/35 rounded-xl px-3.5 py-2.5"
                        role="alert"
                      >
                        {cooldownLeft > 0 ? `Too many attempts, try again in ${cooldownLeft}s.` : error}
                      </motion.p>
                    )}
                  </AnimatePresence>

                  <Button
                    type="submit"
                    disabled={busy || cooldownLeft > 0 || !isOnline}
                    aria-busy={busy}
                    className="w-full h-12 rounded-xl bg-gradient-to-b from-[#F8B671] to-[#F29C47] hover:brightness-105 text-[#0C101B] font-semibold text-sm shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_12px_28px_-8px_rgba(245,166,91,0.6)] focus-visible:ring-[#F5A65B] focus-visible:ring-offset-0 group"
                  >
                    {busy ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        <span>Signing in…</span>
                      </>
                    ) : cooldownLeft > 0 ? (
                      `Try again in ${cooldownLeft}s`
                    ) : (
                      <span className="inline-flex items-center gap-1.5">
                        Sign In
                        <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                      </span>
                    )}
                  </Button>
                </form>
              ) : (
                <div className="space-y-4">
                  {otpStep === 'email' ? (
                    <form onSubmit={handleSendOtp} className="space-y-4" noValidate>
                      <div>
                        <Label htmlFor="otp-email" className="text-sm font-medium text-[#F8F5F0]">
                          Email
                        </Label>
                        <input
                          ref={emailInputRef}
                          id="otp-email"
                          type="email"
                          inputMode="email"
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck={false}
                          autoComplete="username"
                          enterKeyHint="send"
                          value={email}
                          onFocus={scrollFieldIntoView}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="you@restaurant.com"
                          className="mt-1.5 flex h-12 w-full rounded-xl border border-[#FFF4E5]/25 bg-[#0C101B]/35 backdrop-blur-sm px-3.5 py-2 text-sm text-[#F8F5F0] placeholder:text-[#F8F5F0]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5A65B]"
                        />
                      </div>

                      {error && (
                        <p role="alert" className="text-sm text-red-100 bg-red-500/20 border border-red-400/35 rounded-xl px-3.5 py-2.5">
                          {error}
                        </p>
                      )}

                      <Button
                        type="submit"
                        disabled={busy || resendLeft > 0 || !isOnline}
                        className="w-full h-12 rounded-xl bg-gradient-to-b from-[#F8B671] to-[#F29C47] text-[#0C101B] font-semibold text-sm"
                      >
                        {busy ? (
                          <>
                            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                            Sending code…
                          </>
                        ) : resendLeft > 0 ? (
                          `Resend in ${resendLeft}s`
                        ) : (
                          'Send code'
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
                        value={otpCode}
                        onChange={setOtpCode}
                        onComplete={handleVerifyOtp}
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
                        disabled={busy || otpCode.length !== 6}
                        onClick={() => handleVerifyOtp(otpCode)}
                        className="w-full h-12 rounded-xl bg-gradient-to-b from-[#F8B671] to-[#F29C47] text-[#0C101B] font-semibold text-sm"
                      >
                        {busy ? (
                          <>
                            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                            Verifying…
                          </>
                        ) : (
                          'Verify & Sign In'
                        )}
                      </Button>

                      <div className="flex items-center justify-between text-xs">
                        <button
                          type="button"
                          disabled={busy || resendLeft > 0}
                          onClick={handleSendOtp}
                          className="min-h-[44px] px-1 text-[#F5A65B] hover:text-[#F8B671] disabled:opacity-50"
                        >
                          {resendLeft > 0 ? `Resend code (${resendLeft}s)` : 'Resend code'}
                        </button>
                        <button
                          type="button"
                          onClick={() => { setOtpStep('email'); setOtpCode(''); setError(''); setNotice(''); }}
                          className="min-h-[44px] px-1 text-[#F8F5F0]/85 hover:text-[#F8F5F0]"
                        >
                          Use a different email
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </motion.div>

        <div className="mt-5 text-center space-y-1.5 text-xs text-[#F8F5F0]/85 drop-shadow-sm">
          <p>Accounts are created by the restaurant owner, in Settings → Users &amp; Staff.</p>
          <p className="text-[#F8F5F0]/75">
            Powered by Digitize · v{appVersion} ·{' '}
            <a href={termsUrl} target="_blank" rel="noreferrer" className="underline hover:text-[#F5A65B]">
              Terms
            </a>
            {' · '}
            <a href={privacyUrl} target="_blank" rel="noreferrer" className="underline hover:text-[#F5A65B]">
              Privacy
            </a>
          </p>
        </div>
      </motion.div>
    </div>
  );
};

export default Login;
