import React, { createContext, useContext, useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import { queryClient } from '@/lib/queryClient';
import { can, isLimited, levelFor } from '@/lib/permissions';
import { DASHBOARD_STATS_KEY, fetchDashboardStatsFromDb } from '@/hooks/useDashboardStats';

const AuthContext = createContext();

export const useAuth = () => useContext(AuthContext);

const withTimeout = (promise, ms, fallbackError = 'Request timed out') =>
  Promise.race([
    Promise.resolve(promise),
    new Promise((_, reject) => setTimeout(() => reject(new Error(fallbackError)), ms)),
  ]);

const STAFF_CACHE_KEY = 'digibill_staff_cache';

const USER_CACHE_KEYS = [
  'digibill.dismissedNotifications',
  'digibill.muteAlerts',
  'digibill_notifications',
  'digibill_notifications_muted',
  'digibill_shop_settings',
  STAFF_CACHE_KEY,
];

const readCachedStaff = (userId) => {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(STAFF_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed
      && parsed.id === userId
      && parsed.is_active === true
      && parsed.role
      && !parsed.must_change_password
    ) {
      return parsed;
    }
  } catch {
    // Ignore storage errors
  }
  return null;
};

const SAFE_STAFF_COLUMNS =
  'id, email, full_name, role, is_active, must_change_password, has_pin, pin_failed_attempts, pin_locked_until, can_edit_invoices, created_at';
const SAFE_LEGACY_STAFF_COLUMNS =
  'id, email, full_name, role, is_active, must_change_password, pin_failed_attempts, pin_locked_until, can_edit_invoices, created_at';

const writeCachedStaff = (row) => {
  try {
    if (row && row.id && row.is_active && row.role && !row.must_change_password) {
      localStorage.setItem(STAFF_CACHE_KEY, JSON.stringify({
        id: row.id,
        email: row.email,
        full_name: row.full_name,
        role: row.role,
        is_active: true,
        must_change_password: false,
        can_edit_invoices: Boolean(row.can_edit_invoices),
        has_pin: Boolean(row.has_pin ?? row.pin_hash),
      }));
    } else {
      localStorage.removeItem(STAFF_CACHE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
};

const POS_IDLE_KEY = 'digibill.posIdleMinutes';

const readPosIdleMinutes = () => {
  try {
    const val = Number(localStorage.getItem(POS_IDLE_KEY) || 0);
    return [0, 2, 5, 15].includes(val) ? val : 0;
  } catch {
    return 0;
  }
};

const clearLocalAppState = () => {
  try {
    USER_CACHE_KEYS.forEach((key) => localStorage.removeItem(key));
  } catch {
    // Ignore storage access errors in restricted environments
  }
};

export const AuthProvider = ({ children }) => {
  const [session, setSession] = useState(null);
  const [staff, setStaff] = useState(null);
  const [staffError, setStaffError] = useState('');
  const [loading, setLoading] = useState(true);
  const [authProgress, setAuthProgress] = useState(12);
  const [sessionNotice, setSessionNotice] = useState('');
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const [posLocked, setPosLocked] = useState(false);
  const [posIdleMinutes, setPosIdleMinutesState] = useState(readPosIdleMinutes);

  const intentionalSignOutRef = useRef(false);

  const loadStaff = useCallback(async (userId, { background = false } = {}) => {
    if (!userId) {
      setStaff(null);
      setStaffError('');
      return null;
    }
    if (!background) {
      setStaffError('');
    }

    const fetchOnce = async () => {
      let res = await withTimeout(
        supabase.from('staff').select(SAFE_STAFF_COLUMNS).eq('id', userId).maybeSingle(),
        10000,
        'Can’t reach the server — retry.',
      );
      if (
        res.error
        && (res.error.code === '42703' || res.error.code === 'PGRST204' || /has_pin/i.test(res.error.message || ''))
      ) {
        res = await withTimeout(
          supabase.from('staff').select(SAFE_LEGACY_STAFF_COLUMNS).eq('id', userId).maybeSingle(),
          10000,
          'Can’t reach the server — retry.',
        );
      }
      return res;
    };

    const resolveCachedOrError = (message) => {
      const cached = readCachedStaff(userId);
      if (cached) {
        setStaff((prev) => (prev?.id === userId ? prev : cached));
        setStaffError('');
        return cached;
      }
      setStaff(null);
      setStaffError(message || 'Can’t reach the server — retry.');
      return null;
    };

    try {
      let { data, error } = await fetchOnce();
      if (error && !background) {
        await new Promise((r) => setTimeout(r, 600));
        ({ data, error } = await fetchOnce());
      }

      if (error) {
        return resolveCachedOrError(error.message);
      }

      writeCachedStaff(data);
      setStaff(data);
      setStaffError('');
      return data;
    } catch (err) {
      return resolveCachedOrError(err?.message);
    }
  }, []);

  const performSignOut = useCallback(async (notice = '') => {
    intentionalSignOutRef.current = true;
    try {
      await Promise.race([
        supabase.auth.signOut(),
        new Promise((resolve) => setTimeout(resolve, 2500)),
      ]);
    } catch {
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    } finally {
      queryClient.clear();
      clearLocalAppState();
      setSession(null);
      setStaff(null);
      setStaffError('');
      setPasswordRecovery(false);
      setPosLocked(false);
      if (notice) setSessionNotice(notice);
      setTimeout(() => {
        intentionalSignOutRef.current = false;
      }, 500);
    }
  }, []);

  useEffect(() => {
    let active = true;
    // Safety net: never trap the user on the splash screen if storage/network locks up.
    const safetyTimer = setTimeout(() => {
      if (active) setLoading(false);
    }, 12000);

    const init = async () => {
      try {
        if (active) setAuthProgress(25);
        const { data: { session: current }, error } = await withTimeout(
          supabase.auth.getSession(),
          10000,
          'Session check timed out',
        );
        if (!active) return;
        if (error) {
          setSession(null);
          setStaff(null);
          setAuthProgress(100);
          setLoading(false);
          return;
        }
        setSession(current);
        if (current?.user) {
          queryClient.prefetchQuery({
            queryKey: DASHBOARD_STATS_KEY,
            queryFn: fetchDashboardStatsFromDb,
          }).catch(() => {});
          // Only block startup on fail-closed staff verification if we don't have
          // a previously verified active snapshot; revalidate in background either way.
          const cachedStaff = readCachedStaff(current.user.id);
          if (cachedStaff) {
            setStaff(cachedStaff);
            setAuthProgress(100);
            if (active) setLoading(false);
            loadStaff(current.user.id, { background: true }).then((fresh) => {
              if (active && fresh && !fresh.is_active) {
                performSignOut('Your account was deactivated — contact the owner.');
              }
            });
          } else {
            setAuthProgress(60);
            await loadStaff(current.user.id);
            if (active) setAuthProgress(95);
          }
        } else {
          setAuthProgress(90);
        }
      } catch (err) {
        // Only clear session if the stored refresh token itself was rejected;
        // transient network slowness should let onAuthStateChange finish restoring.
        if (active && !/timed out|network|fetch/i.test(err?.message || '')) {
          setSession(null);
          setStaff(null);
        }
      } finally {
        clearTimeout(safetyTimer);
        if (active) {
          setAuthProgress(100);
          setLoading(false);
        }
      }
    };

    init();

    const { data: listener } = supabase.auth.onAuthStateChange(async (event, next) => {
      if (!active) return;

      if (event === 'PASSWORD_RECOVERY') {
        setPasswordRecovery(true);
      }

      if (event === 'SIGNED_OUT') {
        queryClient.clear();
        clearLocalAppState();
        setSession(null);
        setStaff(null);
        setStaffError('');
        setPasswordRecovery(false);
        setPosLocked(false);
        if (!intentionalSignOutRef.current) {
          setSessionNotice('Your session ended, please sign in again.');
        }
        return;
      }

      if (event === 'TOKEN_REFRESHED' && !next) {
        await performSignOut('Your session ended, please sign in again.');
        return;
      }

      setSession(next);
      if (next?.user) {
        if (event === 'SIGNED_IN') {
          setSessionNotice('');
        }
        const loaded = await loadStaff(next.user.id, { background: Boolean(readCachedStaff(next.user.id)) });
        if (event === 'TOKEN_REFRESHED' && loaded && !loaded.is_active) {
          await performSignOut('Your account was deactivated — contact the owner.');
        }
      } else {
        setStaff(null);
      }
    });

    return () => {
      active = false;
      clearTimeout(safetyTimer);
      listener?.subscription?.unsubscribe();
    };
  }, [loadStaff, performSignOut]);

  // Realtime listener: if staff.is_active becomes false while signed in, sign out immediately.
  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) return undefined;

    const channel = supabase
      .channel(`staff-status-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'staff', filter: `id=eq.${userId}` },
        (payload) => {
          if (payload.eventType === 'DELETE' || payload.new?.is_active === false) {
            performSignOut('Your account was deactivated — contact the owner.');
            return;
          }
          if (payload.new) {
            writeCachedStaff(payload.new);
            setStaff(payload.new);
          }
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session?.user?.id, performSignOut]);

  const signIn = useCallback(async (email, password) => {
    setSessionNotice('');
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (!error && data?.user) {
      Promise.resolve(supabase.rpc('log_audit_event', { p_event_type: 'auth.signed_in' })).catch(() => {});
    }
    return error;
  }, []);

  const signOut = useCallback(async () => {
    if (session?.user?.id) {
      try {
        await Promise.race([
          Promise.resolve(supabase.rpc('log_audit_event', { p_event_type: 'auth.signed_out' })),
          new Promise((resolve) => setTimeout(resolve, 800)),
        ]);
      } catch {
        // Never block sign-out if audit RPC fails or the table/function is unavailable
      }
    }
    await performSignOut('');
  }, [performSignOut, session?.user?.id]);

  const retryStaffLoad = useCallback(async () => {
    if (!session?.user?.id) return;
    await loadStaff(session.user.id);
  }, [loadStaff, session?.user?.id]);

  const completePasswordReset = useCallback(async () => {
    let rpcError = null;
    try {
      const res = await supabase.rpc('clear_must_change_password');
      rpcError = res?.error || null;
    } catch (err) {
      rpcError = err;
    }
    setPasswordRecovery(false);
    let updatedStaff = null;
    if (session?.user?.id) {
      updatedStaff = await loadStaff(session.user.id);
    }
    if (rpcError && updatedStaff?.must_change_password) {
      return {
        ok: false,
        error: 'Password was updated, but account status could not be refreshed. Please sign out and sign in again.',
      };
    }
    return { ok: true, error: null };
  }, [loadStaff, session?.user?.id]);

  const setPosIdleMinutes = useCallback((minutes) => {
    const allowed = [0, 2, 5, 15].includes(Number(minutes)) ? Number(minutes) : 0;
    setPosIdleMinutesState(allowed);
    try {
      localStorage.setItem(POS_IDLE_KEY, String(allowed));
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const isActiveStaff = Boolean(staff?.is_active && staff?.role);
  const role = isActiveStaff ? staff.role : null;
  const mustChangePassword = Boolean(passwordRecovery || staff?.must_change_password);
  const hasPosPin = Boolean(staff?.has_pin ?? staff?.pin_hash);

  // Shared-device POS idle auto-lock when configured and a PIN is set.
  useEffect(() => {
    if (!session || !isActiveStaff || posLocked || mustChangePassword || !hasPosPin || posIdleMinutes <= 0) {
      return undefined;
    }

    let timer = null;
    let lastReset = 0;

    const arm = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        setPosLocked(true);
      }, posIdleMinutes * 60 * 1000);
    };

    const onActivity = () => {
      const now = Date.now();
      if (now - lastReset < 5000) return;
      lastReset = now;
      arm();
    };

    arm();
    window.addEventListener('pointerdown', onActivity, { passive: true });
    window.addEventListener('keydown', onActivity);
    window.addEventListener('touchstart', onActivity, { passive: true });

    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('pointerdown', onActivity);
      window.removeEventListener('keydown', onActivity);
      window.removeEventListener('touchstart', onActivity);
    };
  }, [session, isActiveStaff, posLocked, mustChangePassword, hasPosPin, posIdleMinutes]);

  const value = useMemo(() => ({
    session,
    user: session?.user || null,
    staff,
    staffError,
    isActiveStaff,
    role,
    isOwner: role === 'owner',
    canManageSettings: role === 'owner' || role === 'manager',
    can: (capability) => can(role, capability, staff),
    isLimited: (capability) => isLimited(role, capability, staff),
    levelFor: (capability) => levelFor(role, capability, staff),
    loading,
    authProgress,
    sessionNotice,
    clearSessionNotice: () => setSessionNotice(''),
    mustChangePassword,
    completePasswordReset,
    hasPosPin,
    posIdleMinutes,
    setPosIdleMinutes,
    posLocked,
    lockPos: () => setPosLocked(true),
    unlockPos: () => setPosLocked(false),
    retryStaffLoad,
    signIn,
    signOut,
  }), [
    session,
    staff,
    staffError,
    isActiveStaff,
    role,
    loading,
    authProgress,
    sessionNotice,
    mustChangePassword,
    completePasswordReset,
    hasPosPin,
    posIdleMinutes,
    setPosIdleMinutes,
    posLocked,
    retryStaffLoad,
    signIn,
    signOut,
  ]);

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};
