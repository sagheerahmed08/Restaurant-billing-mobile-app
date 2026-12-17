import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { UtensilsCrossed, Loader2, Eye, EyeOff, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/contexts/AuthContext';
import { useShopSettings } from '@/contexts/ShopSettingsContext';

const LANDSCAPE_QUERY = '(min-width: 768px), (orientation: landscape)';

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
  const [isLandscape, setIsLandscape] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia(LANDSCAPE_QUERY).matches
      : false
  );
  const [videoReady, setVideoReady] = useState(false);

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
    if (!mqLayout) return;
    setIsLandscape(mqLayout.matches);
    const onLayoutChange = (e) => {
      setVideoReady(false);
      setIsLandscape(e.matches);
    };
    mqLayout.addEventListener?.('change', onLayoutChange);
    return () => mqLayout.removeEventListener?.('change', onLayoutChange);
  }, []);

  const baseUrl = import.meta.env.BASE_URL || './';
  const mediaVariant = isLandscape ? 'landscape' : 'portrait';
  const posterSrc = `${baseUrl}login-bg-${mediaVariant}-poster.jpg`;
  const videoSrc = `${baseUrl}login-bg-${mediaVariant}.mp4`;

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
      {/* Responsive portrait (mobile) / landscape (tablet & web) restaurant backdrop */}
      <div className="absolute inset-0 pointer-events-none select-none overflow-hidden" aria-hidden="true">
        <img
          src={posterSrc}
          alt=""
          className="absolute inset-0 w-full h-full object-cover scale-[1.01]"
        />
        {!reduceMotion && (
          <AnimatePresence mode="wait">
            <motion.video
              key={mediaVariant}
              src={videoSrc}
              poster={posterSrc}
              autoPlay
              loop
              muted
              playsInline
              preload="auto"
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
        {/* Atmospheric dark-amber scrim for crisp glass & text legibility over bright highlights */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 42%, rgba(12, 16, 27, 0.28) 0%, rgba(12, 16, 27, 0.72) 100%)',
          }}
        />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: 'easeOut' }}
        className="relative z-10 w-full max-w-sm"
      >
        <div className="text-center mb-7">
          <motion.div
            initial={{ scale: 0.85, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 360, damping: 24 }}
            className="w-14 h-14 rounded-2xl mx-auto mb-3.5 flex items-center justify-center border border-[#FFF4E5]/25 bg-[#0C101B]/45 backdrop-blur-md text-[#F5A65B] shadow-[0_10px_28px_-8px_rgba(0,0,0,0.6)]"
          >
            <UtensilsCrossed className="w-6 h-6" strokeWidth={1.9} />
          </motion.div>
          <motion.h1
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: 0.05 }}
            className="text-[28px] font-semibold tracking-[-0.025em] leading-tight text-[#F8F5F0] drop-shadow-sm"
          >
            {settings.shopName || 'Digitize'}
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: 0.1 }}
            className="text-sm text-[#F8F5F0]/80 mt-1.5"
          >
            Sign in to take orders
          </motion.p>
        </div>

        <motion.form
          key={errorNonce}
          onSubmit={submit}
          initial={errorNonce === 0 ? { opacity: 0, y: 14 } : false}
          animate={error ? { opacity: 1, y: 0, x: [0, -6, 6, -4, 4, 0] } : { opacity: 1, y: 0, x: 0 }}
          transition={{ duration: error ? 0.34 : 0.32, delay: errorNonce === 0 ? 0.12 : 0 }}
          className="glass-sheen rounded-3xl p-6 space-y-4 border border-[#FFF4E5]/25 bg-[#0C101B]/12 backdrop-blur-md shadow-[0_20px_50px_-15px_rgba(0,0,0,0.55)]"
          style={{ WebkitBackdropFilter: 'blur(10px) saturate(135%)' }}
        >
          <div>
            <Label htmlFor="email" className="text-sm font-medium text-[#F8F5F0] drop-shadow-sm">
              Email
            </Label>
            <input
              id="email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 flex h-12 w-full rounded-xl border border-[#FFF4E5]/25 bg-[#0C101B]/25 backdrop-blur-sm px-3.5 py-2 text-sm text-[#F8F5F0] placeholder:text-[#F8F5F0]/55 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5A65B] focus-visible:border-[#F5A65B]/70"
              placeholder="you@restaurant.com"
            />
          </div>

          <div>
            <Label htmlFor="password" className="text-sm font-medium text-[#F8F5F0] drop-shadow-sm">
              Password
            </Label>
            <div className="relative mt-1.5">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="flex h-12 w-full rounded-xl border border-[#FFF4E5]/25 bg-[#0C101B]/25 backdrop-blur-sm pl-3.5 pr-12 py-2 text-sm text-[#F8F5F0] placeholder:text-[#F8F5F0]/55 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5A65B] focus-visible:border-[#F5A65B]/70"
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

        <p className="text-xs text-[#F8F5F0]/75 text-center mt-5 leading-relaxed drop-shadow-sm">
          Accounts are created by the restaurant owner, in Settings → Users &amp; Staff.
        </p>
      </motion.div>
    </div>
  );
};

export default Login;
