import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, ShieldCheck, UserRound } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/contexts/AuthContext';

const ROLES = [
  { value: 'owner', label: 'Owner', hint: 'Full access, can correct paid invoices' },
  { value: 'manager', label: 'Manager', hint: 'Everything except staff management' },
  { value: 'cashier', label: 'Cashier', hint: 'Take and settle orders only' },
];

const StaffSettings = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { isOwner, user, authRequired } = useAuth();
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchStaff = useCallback(async () => {
    setLoading(true);
    setError('');
    const { data, error: queryError } = await supabase
      .from('staff')
      .select('*')
      .order('created_at', { ascending: true });
    // "table missing" isn't a failure worth alarming about — the banner above
    // already explains that the auth migration hasn't been run yet.
    const tableMissing = queryError && /does not exist|schema cache/i.test(queryError.message || '');
    if (queryError && !tableMissing) setError(queryError.message);
    setStaff(data || []);
    setLoading(false);
  }, []);

  useEffect(() => { fetchStaff(); }, [fetchStaff]);

  const changeRole = async (member, role) => {
    // Demoting yourself removes the only account that can grant the role back,
    // leaving the restaurant with no owner and no in-app way to recover.
    if (member.id === user?.id) {
      toast({
        title: 'That’s you',
        description: 'Ask another owner to change your role — demoting yourself would lock everyone out of staff management.',
        variant: 'destructive',
      });
      return;
    }
    const { error: updateError } = await supabase.from('staff').update({ role }).eq('id', member.id);
    if (updateError) {
      toast({ title: 'Couldn’t change role', description: updateError.message, variant: 'destructive' });
      return;
    }
    toast({ title: 'Role updated', description: `${member.full_name || member.email} is now ${role}.` });
    fetchStaff();
  };

  const toggleActive = async (member) => {
    if (member.id === user?.id) {
      toast({ title: 'That’s you', description: 'You can’t deactivate your own account.', variant: 'destructive' });
      return;
    }
    const { error: updateError } = await supabase
      .from('staff').update({ is_active: !member.is_active }).eq('id', member.id);
    if (updateError) {
      toast({ title: 'Couldn’t update', description: updateError.message, variant: 'destructive' });
      return;
    }
    fetchStaff();
  };

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
      <div className="flex items-center gap-3">
        <button onClick={() => navigate('/settings')} aria-label="Back to settings" className="w-10 h-10 rounded-full bg-card border border-border flex items-center justify-center shadow-sm">
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <h1 className="text-[26px] font-bold tracking-tight">Users &amp; Staff</h1>
          <p className="text-sm text-muted-foreground">Who can use this POS</p>
        </div>
      </div>

      {!authRequired && (
        <div className="rounded-2xl border border-amber-400/40 bg-amber-50 dark:bg-amber-900/20 p-4 text-sm">
          <p className="font-semibold">Authentication is not enabled yet</p>
          <p className="text-muted-foreground mt-1">
            Run <code className="font-mono text-xs">supabase_auth_migration.sql</code> after creating your first
            user in the Supabase dashboard. Until then the database is open to anyone holding the app’s key.
          </p>
        </div>
      )}

      {loading && <div className="space-y-3">{[1, 2].map((n) => <div key={n} className="h-20 rounded-2xl bg-muted animate-pulse" />)}</div>}

      {!loading && error && (
        <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-5 text-sm">
          <p className="font-semibold">Couldn’t load staff</p>
          <p className="mt-1 text-muted-foreground">{error}</p>
          <Button variant="outline" className="mt-3" onClick={fetchStaff}>Retry</Button>
        </div>
      )}

      {!loading && !error && staff.length === 0 && (
        <div className="rounded-2xl bg-card border border-border p-10 text-center">
          <UserRound className="w-10 h-10 mx-auto text-primary/50 mb-3" />
          <p className="font-semibold">No staff accounts</p>
          <p className="text-sm text-muted-foreground mt-1">
            Add users in Supabase → Authentication → Users. They appear here on first sign-in.
          </p>
        </div>
      )}

      {!loading && !error && staff.map((member) => (
        <div key={member.id} className="rounded-2xl bg-card border border-border p-4 space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              {member.role === 'owner' ? <ShieldCheck className="w-5 h-5" /> : <UserRound className="w-5 h-5" />}
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-sm truncate">
                {member.full_name || member.email}
                {member.id === user?.id && <span className="text-muted-foreground font-normal"> · you</span>}
              </p>
              <p className="text-xs text-muted-foreground truncate">{member.email}</p>
            </div>
            <button
              onClick={() => toggleActive(member)}
              disabled={!isOwner}
              className={`text-[10px] font-bold px-2 py-1 rounded-full disabled:opacity-60 ${
                member.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-muted text-muted-foreground'
              }`}
            >
              {member.is_active ? 'Active' : 'Disabled'}
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {ROLES.map((role) => (
              <button
                key={role.value}
                onClick={() => changeRole(member, role.value)}
                disabled={!isOwner || member.role === role.value || member.id === user?.id}
                title={member.id === user?.id ? 'You can’t change your own role' : role.hint}
                className={`min-h-[44px] rounded-xl border text-xs font-semibold transition-colors disabled:opacity-60 ${
                  member.role === role.value ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'
                }`}
              >
                {role.label}
              </button>
            ))}
          </div>
        </div>
      ))}

      {!isOwner && staff.length > 0 && (
        <p className="text-xs text-muted-foreground px-1">Only an owner can change roles or deactivate accounts.</p>
      )}
    </motion.div>
  );
};

export default StaffSettings;
