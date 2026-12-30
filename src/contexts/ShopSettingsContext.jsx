
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { notifyCacheStatsChanged } from '@/lib/appCache';
import { readLocalDefaultPage, writeLocalDefaultPage } from '@/lib/defaultPage';

const ShopSettingsContext = createContext();

export const useShopSettings = () => useContext(ShopSettingsContext);

const LOCAL_DARK_KEY = 'digibill.darkMode';
const LOCAL_THEME_KEY = 'digibill.theme';
const CACHED_SETTINGS_KEY = 'digibill_shop_settings';

const scopedKey = (base, userId) => (userId ? `${base}.${userId}` : base);

const readCachedSettings = () => {
  try {
    const raw = localStorage.getItem(CACHED_SETTINGS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
};

const writeCachedSettings = (next) => {
  try {
    localStorage.setItem(CACHED_SETTINGS_KEY, JSON.stringify(next));
    notifyCacheStatsChanged();
  } catch {
    // Ignore storage access errors.
  }
};

const readLocalDarkMode = (userId = null) => {
  try {
    if (userId) {
      const scoped = localStorage.getItem(scopedKey(LOCAL_DARK_KEY, userId));
      if (scoped === 'true') return true;
      if (scoped === 'false') return false;
    }
    const raw = localStorage.getItem(LOCAL_DARK_KEY);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch {
    // Ignore blocked storage in private/sandboxed contexts.
  }
  return null;
};

const writeLocalDarkMode = (value, userId = null) => {
  try {
    const val = String(Boolean(value));
    if (userId) {
      localStorage.setItem(scopedKey(LOCAL_DARK_KEY, userId), val);
    }
    localStorage.setItem(LOCAL_DARK_KEY, val);
  } catch {
    // Ignore storage errors.
  }
};

const readLocalTheme = (userId = null) => {
  try {
    if (userId) {
      const scoped = localStorage.getItem(scopedKey(LOCAL_THEME_KEY, userId));
      if (scoped) return scoped;
    }
    return localStorage.getItem(LOCAL_THEME_KEY);
  } catch {
    return null;
  }
};

const writeLocalTheme = (value, userId = null) => {
  try {
    localStorage.setItem(scopedKey(LOCAL_THEME_KEY, userId), String(value || 'default'));
  } catch {
    // Ignore storage errors.
  }
};

const FOOTER_FIELD_KEY = '__footer_message';
export const DEFAULT_FOOTER_MESSAGE = 'Thank you for dining with us!';

const defaultSettings = {
  shopName: 'My Restaurant',
  address: '',
  phone: '',
  email: '',
  ownerEmail: '',
  gstNo: '',
  currency: { name: 'INR', symbol: '₹' },
  taxRate: 0.05,
  darkMode: false,
  customFields: {},
  footerMessage: DEFAULT_FOOTER_MESSAGE,
  theme: 'default',
  defaultPage: 'dashboard',
  whatsappPhoneNumberId: '',
  whatsappTemplateName: 'bill_notification',
  paymentMethods: { cash: true, upi: true, card: true },
};

const cleanOptionalText = (value) => (typeof value === 'string' ? value.trim() : '');

const cleanCustomFields = (raw) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw)
      .map(([k, v]) => [String(k || '').trim(), String(v ?? '').trim()])
      .filter(([k, v]) => Boolean(k && v && !k.startsWith('__'))),
  );
};

const extractFooterMessage = (rawCustomFields) => {
  if (rawCustomFields && typeof rawCustomFields === 'object' && Object.hasOwn(rawCustomFields, FOOTER_FIELD_KEY)) {
    return String(rawCustomFields[FOOTER_FIELD_KEY] ?? '').trim();
  }
  return DEFAULT_FOOTER_MESSAGE;
};

const buildDbCustomFields = (visibleFields, footerMessage) => {
  const cleaned = cleanCustomFields(visibleFields);
  return {
    ...cleaned,
    [FOOTER_FIELD_KEY]: String(footerMessage ?? '').trim(),
  };
};

export const ShopSettingsProvider = ({ children }) => {
  const [settings, setSettings] = useState(() => {
    const localDark = readLocalDarkMode();
    const cached = readCachedSettings();
    const base = cached ? { ...defaultSettings, ...cached } : defaultSettings;
    return localDark !== null ? { ...base, darkMode: localDark } : base;
  });
  const [loading, setLoading] = useState(true);
  // Once RLS requires a session, the first anonymous read comes back empty.
  // Re-running the fetch when the user id changes picks the real settings up
  // straight after sign-in instead of waiting for a page reload.
  const { user, isActiveStaff, loading: authLoading, can } = useAuth() || {};
  // With RLS on and nobody signed in, "no rows" means "not allowed to see them"
  // rather than "none exist" — seeding defaults then would just fail noisily.
  const canSeedDefaults = Boolean(user && isActiveStaff);

  const fetchSettings = useCallback(async () => {
    if (authLoading) return;
    const uid = user?.id || null;
    const localDark = readLocalDarkMode(uid);
    const localTheme = readLocalTheme(uid);
    const localDefaultPage = readLocalDefaultPage(uid);
    const cached = readCachedSettings();
    const fallbackWithCache = (includeCached = true) => ({
      ...defaultSettings,
      ...(includeCached && cached ? cached : {}),
      ...(localDark !== null ? { darkMode: localDark } : {}),
      ...(localTheme ? { theme: localTheme } : {}),
      defaultPage: localDefaultPage,
    });

    if (!canSeedDefaults) {
      // RLS blocks anonymous shop_settings reads anyway, so skip the wasted
      // network round trip while logged out and hydrate as soon as user signs in.
      setSettings(fallbackWithCache(false));
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('shop_settings')
        .select('*')
        .limit(1)
        .maybeSingle();

      if (error) {
        console.error('Error fetching settings:', error);
        setSettings(fallbackWithCache());
      } else if (data) {
        const next = {
          shopName: cleanOptionalText(data.shopname) || defaultSettings.shopName,
          address: cleanOptionalText(data.address),
          phone: cleanOptionalText(data.phone),
          email: cleanOptionalText(data.email),
          ownerEmail: cleanOptionalText(data.owner_email),
          gstNo: cleanOptionalText(data.gstno),
          currency: data.currency ? (typeof data.currency === 'string' ? JSON.parse(data.currency) : data.currency) : defaultSettings.currency,
          taxRate: data.taxrate !== null ? data.taxrate : defaultSettings.taxRate,
          darkMode: localDark !== null ? localDark : (data.dark_mode !== null ? data.dark_mode : defaultSettings.darkMode),
          customFields: cleanCustomFields(data.custom_fields),
          footerMessage: extractFooterMessage(data.custom_fields),
          theme: localTheme || data.theme || defaultSettings.theme,
          defaultPage: localDefaultPage,
          whatsappPhoneNumberId: cleanOptionalText(data.whatsapp_phone_number_id),
          whatsappTemplateName: cleanOptionalText(data.whatsapp_template_name) || defaultSettings.whatsappTemplateName,
          // Column arrives only after supabase_pos_migration.sql; fall back so
          // every method stays available on an un-migrated database.
          paymentMethods: data.payment_methods && typeof data.payment_methods === 'object'
            ? { ...defaultSettings.paymentMethods, ...data.payment_methods }
            : defaultSettings.paymentMethods,
        };
        setSettings(next);
        writeCachedSettings(next);
      } else if (!canSeedDefaults) {
        setSettings(fallbackWithCache());
      } else {
        const { error: insertError } = await supabase
          .from('shop_settings')
          .insert([{
            shopname: defaultSettings.shopName,
            address: defaultSettings.address,
            phone: defaultSettings.phone,
            email: defaultSettings.email,
            gstno: defaultSettings.gstNo,
            currency: defaultSettings.currency,
            taxrate: defaultSettings.taxRate,
            dark_mode: defaultSettings.darkMode,
            custom_fields: defaultSettings.customFields,
            theme: defaultSettings.theme,
            whatsapp_phone_number_id: defaultSettings.whatsappPhoneNumberId,
            whatsapp_template_name: defaultSettings.whatsappTemplateName,
          }]);
        if (insertError) {
          console.error('Error inserting default settings:', insertError);
          setSettings(fallbackWithCache());
        }
      }
    } catch (err) {
      console.error('Catastrophic error fetching settings:', err);
      setSettings(fallbackWithCache());
    } finally {
      setLoading(false);
    }
  }, [authLoading, user?.id, canSeedDefaults]);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const updateSetting = useCallback(async (key, value) => {
    const prevSettings = settingsRef.current;
    const newSettings = { ...prevSettings, [key]: value };
    settingsRef.current = newSettings;
    setSettings(newSettings);

    // Dark mode and theme are persisted per user account so every staff
    // member keeps their own preferences without touching shared shop_settings.
    const uid = user?.id || null;
    if (key === 'darkMode') {
      writeLocalDarkMode(value, uid);
      writeCachedSettings(newSettings);
      return { ok: true };
    }
    if (key === 'theme') {
      writeLocalTheme(value, uid);
      writeCachedSettings(newSettings);
      return { ok: true };
    }
    if (key === 'defaultPage') {
      const normalized = writeLocalDefaultPage(value, uid);
      const updated = { ...prevSettings, defaultPage: normalized };
      settingsRef.current = updated;
      setSettings(updated);
      writeCachedSettings(updated);
      return { ok: true };
    }

    const dbKeyMap = {
      shopName: 'shopname',
      email: 'email',
      ownerEmail: 'owner_email',
      gstNo: 'gstno',
      taxRate: 'taxrate',
      darkMode: 'dark_mode',
      customFields: 'custom_fields',
      footerMessage: 'custom_fields',
      theme: 'theme',
      whatsappPhoneNumberId: 'whatsapp_phone_number_id',
      whatsappTemplateName: 'whatsapp_template_name',
      paymentMethods: 'payment_methods',
    };
    const dbKey = dbKeyMap[key] || key;
    const dbValue = (key === 'customFields' || key === 'footerMessage')
      ? buildDbCustomFields(newSettings.customFields, newSettings.footerMessage)
      : value;

    try {
      const { data, error: selectError } = await supabase
        .from('shop_settings')
        .select('id')
        .limit(1)
        .single();
      
      if (selectError && selectError.code !== 'PGRST116') throw selectError;

      if (data && data.id) {
        const { error: updateError } = await supabase
          .from('shop_settings')
          .update({ [dbKey]: dbValue }) 
          .eq('id', data.id);
        if (updateError) throw updateError;
      } else {
          const payload = {
            shopname: newSettings.shopName,
            address: newSettings.address,
            phone: newSettings.phone,
            email: newSettings.email,
            gstno: newSettings.gstNo,
            currency: newSettings.currency,
            taxrate: newSettings.taxRate,
            dark_mode: newSettings.darkMode,
            custom_fields: buildDbCustomFields(newSettings.customFields, newSettings.footerMessage),
            theme: newSettings.theme,
            whatsapp_phone_number_id: newSettings.whatsappPhoneNumberId,
            whatsapp_template_name: newSettings.whatsappTemplateName,
            payment_methods: newSettings.paymentMethods,
          };
          payload[dbKey] = dbValue;
          
          const { error: insertError } = await supabase
            .from('shop_settings')
            .insert([payload]);
          if (insertError) throw insertError;
      }
      writeCachedSettings(newSettings);
      return { ok: true };
    } catch (error) {
      console.error(`Error updating setting ${key}:`, error);
      if (key !== 'darkMode' && key !== 'theme') {
        setSettings(prevSettings);
      }
      return { ok: false, error };
    }
  }, [can, user?.id]);
  
  useEffect(() => {
    const root = window.document.documentElement;
    if (settings.darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.setAttribute('data-theme', settings.theme || 'default');
    const themeMeta = window.document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', settings.darkMode ? '#0C1019' : '#EAF0FD');
    }
    try {
      localStorage.setItem(LOCAL_DARK_KEY, String(Boolean(settings.darkMode)));
    } catch {
      // Ignore storage access errors.
    }
    window.AndroidThemeBridge?.setDarkMode?.(Boolean(settings.darkMode));
  }, [settings.darkMode, settings.theme]);

  const value = useMemo(
    () => ({ settings, updateSetting, refreshSettings: fetchSettings, loading }),
    [settings, updateSetting, fetchSettings, loading],
  );

  return (
    <ShopSettingsContext.Provider value={value}>
      {children}
    </ShopSettingsContext.Provider>
  );
};
