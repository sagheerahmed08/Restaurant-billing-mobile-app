import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { UtensilsCrossed, Loader2, Eye, EyeOff, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/contexts/AuthContext';
import { useShopSettings } from '@/contexts/ShopSettingsContext';

const Login = () => {
  const { signIn } = useAuth();
  const { settings } = useShopSettings();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [errorNonce, setErrorNonce] = useState(0);
  const [busy, setBusy] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    setReduceMotion(mq.matches);
    const onChange = (e) => setReduceMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const baseUrl = import.meta.env.BASE_URL || './';
  const posterSrc = `${baseUrl}login-bg-poster.jpg`;
  const videoSrc = `${baseUrl}login-bg.mp4`;

  const submit = async (event) => {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      setErrorNonce((n) => n + 1);
      return;
    }
    setBusy(true);
    setError('');
    const failure = await signIn(email, password);
    setBusy(false);
    if (failure) {
      // "Email not confirmed" is accurate and useless: the account exists, the
      // password is right, and the person has no idea a link is waiting in an
      // inbox. Say where to look and who can fix it.
      const notConfirmed = /not confirmed|confirm.*email/i.test(failure.message || '');
      setErrorNonce((n) => n + 1);
      setError(
        /invalid login/i.test(failure.message)
          ? 'That email and password combination is not recognised.'
          : notConfirmed
            ? `This account isn’t confirmed yet. Open the confirmation link sent to ${email.trim()}, or ask the owner to confirm it for you.`
            : failure.message
      );
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden flex items-center justify-center px-5 pt-[calc(env(safe-area-inset-top)+2.5rem)] pb-[calc(env(safe-area-inset-bottom)+2.5rem)] bg-[#0C101B] text-[#F8F5F0]">
      {/* HyperFrames ambient twilight backdrop */}
      <div className="absolute inset-0 pointer-events-none select-none" aria-hidden="true">
        {reduceMotion ? (
          <img
            src={posterSrc}
            alt=""
            className="w-full h-full object-cover"
          />
        ) : (
          <video
            src={videoSrc}
            poster={posterSrc}
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            className="w-full h-full object-cover"
          />
        )}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 42%, rgba(12, 16, 27, 0.14) 0%, rgba(12, 16, 27, 0.56) 100%)',
          }}
        />
      </div>

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.45, ease: 'easeOut' }}
        className="relative z-10 w-full max-w-sm"
      >
        <div className="text-center mb-7">
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 360, damping: 24 }}
            className="w-14 h-14 rounded-2xl mx-auto mb-3.5 flex items-center justify-center border border-[#FFF4E5]/20 bg-[#FFF4E5]/10 backdrop-blur-md text-[#F5A65B] shadow-[0_8px_24px_-8px_rgba(0,0,0,0.5)]"
          >
            <UtensilsCrossed className="w-6 h-6" strokeWidth={1.9} />
          </motion.div>
          <h1 className="text-[28px] font-semibold tracking-[-0.025em] leading-tight text-[#F8F5F0]">
            {settings.shopName || 'Digitize'}
          </h1>
          <p className="text-sm text-[#F8F5F0]/75 mt-1.5">
            Sign in to take orders
          </p>
        </div>

        <motion.form
          key={errorNonce}
          onSubmit={submit}
          animate={error ? { x: [0, -6, 6, -4, 4, 0] } : { x: 0 }}
          transition={{ duration: 0.34 }}
          className="glass-sheen rounded-3xl p-6 space-y-4 border border-[#FFF4E5]/20 bg-[#0C101B]/35 backdrop-blur-2xl shadow-[0_24px_60px_-15px_rgba(0,0,0,0.65)]"
          style={{ WebkitBackdropFilter: 'blur(26px) saturate(165%)' }}
        >
          <div>
            <Label htmlFor="email" className="text-sm font-medium text-[#F8F5F0]/90">
              Email
            </Label>
            <input
              id="email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 flex h-12 w-full rounded-xl border border-[#FFF4E5]/20 bg-white/[0.08] px-3.5 py-2 text-sm text-[#F8F5F0] placeholder:text-[#F8F5F0]/45 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5A65B] focus-visible:border-[#F5A65B]/70"
              placeholder="you@restaurant.com"
            />
          </div>

          <div>
            <Label htmlFor="password" className="text-sm font-medium text-[#F8F5F0]/90">
              Password
            </Label>
            <div className="relative mt-1.5">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="flex h-12 w-full rounded-xl border border-[#FFF4E5]/20 bg-white/[0.08] pl-3.5 pr-12 py-2 text-sm text-[#F8F5F0] placeholder:text-[#F8F5F0]/45 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5A65B] focus-visible:border-[#F5A65B]/70"
                placeholder="Enter password"
              />
              <motion.button
                type="button"
                whileTap={{ scale: 0.88 }}
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-10 h-10 rounded-lg flex items-center justify-center text-[#F8F5F0]/65 hover:text-[#F8F5F0] hover:bg-white/10 transition-colors"
              >
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={showPassword ? 'hide' : 'show'}
                    initial={{ scale: 0.7, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.7, opacity: 0 }}
                    transition={{ duration: 0.14 }}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </motion.span>
                </AnimatePresence>
              </motion.button>
            </div>
          </div>

          <AnimatePresence>
            {error && (
              <motion.p
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18 }}
                className="text-sm text-red-100 bg-red-500/20 border border-red-400/35 rounded-xl px-3.5 py-2.5"
                role="alert"
              >
                {error}
              </motion.p>
            )}
          </AnimatePresence>

          <Button
            type="submit"
            disabled={busy}
            className="w-full h-12 rounded-xl bg-gradient-to-b from-[#F8B671] to-[#F29C47] hover:brightness-105 text-[#0C101B] font-semibold text-sm shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_12px_28px_-8px_rgba(245,166,91,0.6)] focus-visible:ring-[#F5A65B] focus-visible:ring-offset-0 group"
          >
            {busy ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Signing in…
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5">
                Sign In
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
              </span>
            )}
          </Button>
        </motion.form>

        <p className="text-xs text-[#F8F5F0]/65 text-center mt-5 leading-relaxed">
          Accounts are created by the restaurant owner, in Settings → Users &amp; Staff.
        </p>
      </motion.div>
    </div>
  );
};

export default Login;
