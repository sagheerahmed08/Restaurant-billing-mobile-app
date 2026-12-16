import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { UtensilsCrossed, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/contexts/AuthContext';
import { useShopSettings } from '@/contexts/ShopSettingsContext';

const Login = () => {
  const { signIn } = useAuth();
  const { settings } = useShopSettings();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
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
    <div className="min-h-screen flex items-center justify-center px-4 bg-gradient-to-b from-primary/[0.06] via-background to-background">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-sm"
      >
        <div className="text-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto mb-3">
            <UtensilsCrossed className="w-7 h-7" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">{settings.shopName || 'Digitize'}</h1>
          <p className="text-sm text-muted-foreground mt-1">Sign in to take orders</p>
        </div>

        <form onSubmit={submit} className="rounded-2xl bg-card border border-border shadow-sm p-5 space-y-4">
          <div>
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 h-11"
              placeholder="you@restaurant.com"
            />
          </div>
          <div>
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 h-11"
            />
          </div>

          {error && (
            <p className="text-sm text-destructive" role="alert">{error}</p>
          )}

          <Button type="submit" className="w-full h-12" disabled={busy}>
            {busy ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Signing in…</> : 'Sign In'}
          </Button>
        </form>

        <p className="text-xs text-muted-foreground text-center mt-4">
          Accounts are created by the restaurant owner, in Settings → Users &amp; Staff.
        </p>
      </motion.div>
    </div>
  );
};

export default Login;
