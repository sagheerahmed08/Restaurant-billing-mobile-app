import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import { queryClient } from '@/lib/queryClient';
import { can, isLimited, levelFor } from '@/lib/permissions';

const AuthContext = createContext();

export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }) => {
  const [session, setSession] = useState(null);
  const [staff, setStaff] = useState(null);
  const [loading, setLoading] = useState(true);
  // Until supabase_auth_migration.sql runs there is no staff table and RLS is
  // still open, so the app has to keep working without anyone signed in.
  const [authRequired, setAuthRequired] = useState(false);

  const loadStaff = useCallback(async (userId) => {
    if (!userId) {
      setStaff(null);
      return;
    }
    const { data, error } = await supabase.from('staff').select('*').eq('id', userId).maybeSingle();
    if (error) {
      setStaff(null);
      return;
    }
    setStaff(data);
  }, []);

  useEffect(() => {
    let active = true;

    const init = async () => {
      const { data: { session: current } } = await supabase.auth.getSession();
      if (!active) return;
      setSession(current);

      // Probing the staff table tells us whether the auth migration has run.
      const { error } = await supabase.from('staff').select('id').limit(1);
      const tableExists = !error || !/does not exist|schema cache/i.test(error.message || '');
      if (active) setAuthRequired(tableExists);

      if (current?.user) await loadStaff(current.user.id);
      if (active) setLoading(false);
    };

    init();

    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      loadStaff(next?.user?.id);
    });

    return () => {
      active = false;
      listener?.subscription?.unsubscribe();
    };
  }, [loadStaff]);

  const signIn = useCallback(async (email, password) => {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    return error;
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    queryClient.clear();
    setStaff(null);
  }, []);

  const role = staff?.role || null;

  const value = useMemo(() => ({
    session,
    user: session?.user || null,
    staff,
    role,
    isOwner: role === 'owner',
    canManageSettings: role === 'owner' || role === 'manager',
    /*
      Ask by capability, not by role name. `can('tables.manage')` survives a
      new role being added; `role === 'manager'` scattered through the
      components is what let Manager and Cashier drift into being the same
      thing while the Staff screen said otherwise.
    */
    can: (capability) => can(role, capability),
    isLimited: (capability) => isLimited(role, capability),
    levelFor: (capability) => levelFor(role, capability),
    loading,
    authRequired,
    signIn,
    signOut,
  }), [session, staff, role, loading, authRequired, signIn, signOut]);

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};
