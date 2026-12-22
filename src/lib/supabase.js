import { createClient } from '@supabase/supabase-js';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { App as CapacitorApp } from '@capacitor/app';
import { rememberManager, rememberStorage } from '@/lib/rememberStorage';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY environment variables. Copy .env.example to .env.local.',
  );
}

const isNative = Capacitor.isNativePlatform();
const SecureAuthStorage = isNative ? registerPlugin('SecureAuthStorage') : null;
const nativeSessionMemory = new Map();

const nativeRememberStorage = {
  getItem: async (key) => {
    try {
      const res = await SecureAuthStorage.getItem({ key });
      if (res?.value !== null && res?.value !== undefined) return res.value;
    } catch {
      // Fall through to legacy migration / memory
    }

    // One-time migration from unencrypted Capacitor Preferences into Keystore storage
    try {
      const { value } = await Preferences.get({ key });
      if (value !== null && value !== undefined) {
        if (rememberManager.isRemembered()) {
          await SecureAuthStorage?.setItem({ key, value }).catch(() => {});
        }
        await Preferences.remove({ key }).catch(() => {});
        return value;
      }
    } catch {
      // Fall back to in-memory Map
    }
    return nativeSessionMemory.has(key) ? nativeSessionMemory.get(key) : null;
  },
  setItem: async (key, value) => {
    const remember = rememberManager.isRemembered();
    if (remember) {
      nativeSessionMemory.delete(key);
      try {
        await SecureAuthStorage.setItem({ key, value });
        await Preferences.remove({ key }).catch(() => {});
        return;
      } catch {
        // Persist in Capacitor Preferences if native Keystore/Keychain throws.
        try {
          await Preferences.set({ key, value });
          return;
        } catch {
          // Fall through to memory if all persistent stores fail
        }
      }
    } else {
      await SecureAuthStorage?.removeItem({ key }).catch(() => {});
      await Preferences.remove({ key }).catch(() => {});
    }
    nativeSessionMemory.set(key, String(value));
  },
  removeItem: async (key) => {
    nativeSessionMemory.delete(key);
    await SecureAuthStorage?.removeItem({ key }).catch(() => {});
    await Preferences.remove({ key }).catch(() => {});
  },
};

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    flowType: 'pkce',
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: !isNative,
    storage: isNative ? nativeRememberStorage : rememberStorage,
  },
});

if (isNative) {
  CapacitorApp.addListener('appStateChange', ({ isActive }) => {
    if (isActive) {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
}
