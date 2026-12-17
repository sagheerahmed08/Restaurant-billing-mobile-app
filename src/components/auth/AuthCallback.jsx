import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { mapAuthError } from '@/lib/authErrors';

const AuthCallback = () => {
  const navigate = useNavigate();
  const { session, loading, isActiveStaff, user, signOut } = useAuth();
  const { settings } = useShopSettings();
  const [error, setError] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const errDesc = params.get('error_description') || params.get('error');
    if (errDesc) {
      setError(mapAuthError({ message: errDesc }, { provider: 'google', shopName: settings.shopName }));
      return;
    }

    const code = params.get('code');
    if (code) {
      supabase.auth.exchangeCodeForSession(code).then(({ error: exchangeError }) => {
        if (exchangeError) {
          setError(mapAuthError(exchangeError, { provider: 'google', shopName: settings.shopName }));
        }
      });
    }
  }, [settings.shopName]);

  useEffect(() => {
    if (loading || error) return;
    if (session && isActiveStaff) {
      navigate('/', { replace: true });
    }
  }, [loading, error, session, isActiveStaff, navigate]);

  if (!loading && session && !isActiveStaff) {
    const email = user?.email || 'this Google account';
    const shop = settings.shopName || 'Digitize';
    return (
      <div className="min-h-screen flex items-center justify-center px-5 bg-[#0C101B] text-[#F8F5F0]">
        <div className="w-full max-w-sm rounded-3xl p-6 border border-[#FFF4E5]/20 bg-[#141A29] text-center space-y-4">
          <AlertTriangle className="w-10 h-10 text-[#F5A65B] mx-auto" />
          <h1 className="text-lg font-semibold">Account not registered</h1>
          <p className="text-sm text-[#F8F5F0]/80">
            This Google account isn&apos;t registered with {shop}. Ask the owner to add {email}.
          </p>
          <Button
            onClick={async () => {
              await signOut();
              navigate('/', { replace: true });
            }}
            className="w-full h-11 rounded-xl bg-[#F5A65B] text-[#0C101B] font-semibold"
          >
            Back to Sign In
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-5 bg-[#0C101B] text-[#F8F5F0]">
      {error ? (
        <div className="w-full max-w-sm rounded-3xl p-6 border border-[#FFF4E5]/20 bg-[#141A29] text-center space-y-4">
          <AlertTriangle className="w-10 h-10 text-red-400 mx-auto" />
          <h1 className="text-lg font-semibold">Sign-in couldn&apos;t finish</h1>
          <p className="text-sm text-[#F8F5F0]/80">{error}</p>
          <Button
            onClick={() => navigate('/', { replace: true })}
            className="w-full h-11 rounded-xl bg-[#F5A65B] text-[#0C101B] font-semibold"
          >
            Back to Sign In
          </Button>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-[#F5A65B]" />
          <p className="text-sm text-[#F8F5F0]/85">Completing sign-in…</p>
        </div>
      )}
    </div>
  );
};

export default AuthCallback;
