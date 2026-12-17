import { createClient } from '@supabase/supabase-js';
import { Capacitor } from '@capacitor/core';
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

const nativeSessionMemory = new Map();

const nativeRememberStorage = {
  getItem: async (key) => {
    try {
      const { value } = await Preferences.get({ key });
      if (value !== null && value !== undefined) return value;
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
        await Preferences.set({ key, value });
        return;
      } catch {
        // Fall through to memory if native storage fails
      }
    } else {
      try {
        await Preferences.remove({ key });
      } catch {
        // Ignore removal error
      }
    }
    nativeSessionMemory.set(key, String(value));
  },
  removeItem: async (key) => {
    nativeSessionMemory.delete(key);
    try {
      await Preferences.remove({ key });
    } catch {
      // Ignore removal error
    }
  },
};

const isNative = Capacitor.isNativePlatform();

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
