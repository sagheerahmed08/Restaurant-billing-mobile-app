import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ShieldCheck, UserRound, UserPlus, KeyRound, Pencil, Mail, FileEdit } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SwitchIndicator } from '@/components/ui/switch';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { validateEmail } from '@/lib/authErrors';
import { readEdgeFunctionResult } from '@/lib/edgeFunctionError';
import { tapLight } from '@/lib/haptics';
import BackButton from '@/components/shared/BackButton';
import { ROLES as ROLE_LIST, ROLE_LABELS, ROLE_SUMMARIES } from '@/lib/permissions';

// Labels and summaries come from the permission table, so what this screen
// promises and what the app enforces cannot drift apart again.
const ROLES = ROLE_LIST.map((value) => ({
  value,
  label: ROLE_LABELS[value],
  hint: ROLE_SUMMARIES[value],
}));

const MIN_PASSWORD = 8;
const EMPTY_FORM = { full_name: '', email: '', password: '', role: 'cashier' };

const StaffSettings = () => {
  const { toast } = useToast();
  const { user, isOwner, can, retryStaffLoad } = useAuth();
  const { settings, updateSetting } = useShopSettings();
  const mayManageStaff = can('staff.manage');
  const mayChangeRoles = can('staff.roles');
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [password, setPassword] = useState({ next: '', confirm: '' });
  const [ownerEmailOpen, setOwnerEmailOpen] = useState(false);
  const [nextOwnerEmail, setNextOwnerEmail] = useState('');
  const [renaming, setRenaming] = useState(null);
  const [newName, setNewName] = useState('');
  const [settingPasswordFor, setSettingPasswordFor] = useState(null);
  const [staffPassword, setStaffPassword] = useState({ next: '', confirm: '' });

  const SAFE_STAFF_COLUMNS =
    'id, email, full_name, role, is_active, must_change_password, has_pin, pin_failed_attempts, pin_locked_until, can_edit_invoices, created_at';
  const SAFE_LEGACY_STAFF_COLUMNS =
    'id, email, full_name, role, is_active, must_change_password, pin_failed_attempts, pin_locked_until, can_edit_invoices, created_at';

  const fetchStaff = useCallback(async () => {
    setLoading(true);
    setError('');
    let { data, error: queryError } = await supabase
      .from('staff')
      .select(SAFE_STAFF_COLUMNS)
      .order('created_at', { ascending: true });
    if (queryError && (queryError.code === '42703' || queryError.code === 'PGRST204' || /has_pin/i.test(queryError.message || ''))) {
      ({ data, error: queryError } = await supabase
        .from('staff')
        .select(SAFE_LEGACY_STAFF_COLUMNS)
        .order('created_at', { ascending: true }));
    }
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

  const toggleInvoiceEdit = async (member) => {
    if (!mayManageStaff || member.role === 'owner') return;
    tapLight();
    const next = !member.can_edit_invoices;
    const { error: updateError } = await supabase
      .from('staff')
      .update({ can_edit_invoices: next })
      .eq('id', member.id);
    if (updateError) {
      const needsMigration = /can_edit_invoices|column|schema cache/i.test(updateError.message || '');
      toast({
        title: 'Couldn’t update permission',
        description: needsMigration
          ? 'Run supabase_invoice_access_no_totp_migration.sql in your Supabase SQL Editor first.'
          : updateError.message,
        variant: 'destructive',
      });
      return;
    }
    toast({
      title: next ? 'Invoice edit enabled' : 'Invoice edit disabled',
      description: next
        ? `${member.full_name || member.email} can now edit settled invoices (deleting stays owner-only).`
        : `${member.full_name || member.email} can no longer edit settled invoices.`,
    });
    fetchStaff();
  };

  const addUser = async (event) => {
    event.preventDefault();
    const email = form.email.trim();
    const fullName = form.full_name.trim();
    if (form.password.trim().length < MIN_PASSWORD) {
      toast({ title: 'Password too short', description: `Use at least ${MIN_PASSWORD} non-space characters.`, variant: 'destructive' });
      return;
    }
    setBusy(true);

    const { data, error: fnError } = await supabase.functions.invoke('admin-create-staff', {
      body: {
        email,
        password: form.password,
        full_name: fullName,
        role: form.role,
      },
    });
    const { payload, errorMessage } = await readEdgeFunctionResult(data, fnError);

    setBusy(false);
    if (fnError || payload?.error) {
      toast({
        title: 'Couldn’t create the account',
        description: errorMessage || 'Unexpected server error.',
        variant: 'destructive',
      });
      return;
    }

    toast({
      title: 'User added',
      description: `${email} can sign in now as ${form.role} and will be asked to set a new password.`,
    });
    setAddOpen(false);
    setForm(EMPTY_FORM);
    fetchStaff();
  };

  // Your own password, changed in place. Anyone can do this for themselves;
  // nobody can do it for someone else without a service key.
  const changeOwnPassword = async (event) => {
    event.preventDefault();
    if (password.next.trim().length < MIN_PASSWORD) {
      toast({ title: 'Password too short', description: `Use at least ${MIN_PASSWORD} non-space characters.`, variant: 'destructive' });
      return;
    }
    if (password.next !== password.confirm) {
      toast({ title: 'Passwords don’t match', description: 'Type the same password in both fields.', variant: 'destructive' });
      return;
    }
    setBusy(true);
    const { error: updateError } = await supabase.auth.updateUser({ password: password.next });
    if (updateError) {
      setBusy(false);
      toast({ title: 'Couldn’t change password', description: updateError.message, variant: 'destructive' });
      return;
    }
    await supabase.auth.signOut({ scope: 'others' }).catch(() => {});
    await supabase.functions.invoke('send-security-email', {
      body: {
        event: 'password_changed',
        device: navigator.userAgent?.slice(0, 100) || 'Web / Mobile POS',
      },
    }).catch(() => {});
    setBusy(false);
    setPasswordOpen(false);
    setPassword({ next: '', confirm: '' });
    toast({ title: 'Password changed', description: 'Other devices were signed out.' });
  };

  // Staff reset their own password using the emailed code on Login -> Forgot password?.
  const sendReset = async (member) => {
    if (!member.email) return;
    setBusy(true);
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(member.email);
    setBusy(false);
    toast(resetError
      ? { title: 'Couldn’t send reset code', description: resetError.message, variant: 'destructive' }
      : { title: 'Reset code sent', description: `${member.email} can enter the emailed code under Login → Forgot password?.` });
  };

  const closeStaffPassword = () => {
    setSettingPasswordFor(null);
    setStaffPassword({ next: '', confirm: '' });
  };

  // Owner sets a staff member's password directly — no emailed code. Runs in
  // an Edge Function because only the service key can change another user's
  // password.
  const setPasswordForStaff = async (event) => {
    event.preventDefault();
    const member = settingPasswordFor;
    if (!member) return;
    if (staffPassword.next.trim().length < MIN_PASSWORD) {
      toast({ title: 'Password too short', description: `Use at least ${MIN_PASSWORD} non-space characters.`, variant: 'destructive' });
      return;
    }
    if (staffPassword.next !== staffPassword.confirm) {
      toast({ title: 'Passwords don’t match', description: 'Type the same password in both fields.', variant: 'destructive' });
      return;
    }
    setBusy(true);
    const { data, error: fnError } = await supabase.functions.invoke('admin-set-staff-password', {
      body: { staff_id: member.id, password: staffPassword.next },
    });
    const { payload, errorMessage } = await readEdgeFunctionResult(data, fnError);
    setBusy(false);
    if (fnError || payload?.error) {
      const notDeployed = /not found|404|failed to send/i.test(errorMessage || '');
      toast({
        title: 'Couldn’t set password',
        description: notDeployed
          ? 'Deploy the admin-set-staff-password Edge Function in Supabase first.'
          : errorMessage || 'Unexpected server error.',
        variant: 'destructive',
      });
      return;
    }
    closeStaffPassword();
    toast({
      title: 'Password set',
      description: `${member.full_name || member.email} can sign in with the new password now. Tell them what it is — it isn’t emailed.`,
    });
  };

  const saveName = async (event) => {
    event.preventDefault();
    setBusy(true);
    const { error: updateError } = await supabase
      .from('staff').update({ full_name: newName.trim() || null }).eq('id', renaming.id);
    setBusy(false);
    if (updateError) {
      toast({ title: 'Couldn’t save the name', description: updateError.message, variant: 'destructive' });
      return;
    }
    setRenaming(null);
    fetchStaff();
  };

  const changeOwnerEmail = async (event) => {
    event.preventDefault();
    const trimmed = nextOwnerEmail.trim().toLowerCase();
    const emailErr = validateEmail(trimmed);
    if (emailErr) {
      toast({ title: 'Invalid email', description: emailErr, variant: 'destructive' });
      return;
    }
    setBusy(true);
    const { data, error: fnError } = await supabase.functions.invoke('admin-update-owner', {
      body: { email: trimmed },
    });
    const { payload, errorMessage } = await readEdgeFunctionResult(data, fnError);
    if (fnError || payload?.error) {
      setBusy(false);
      toast({
        title: 'Couldn’t update owner email',
        description: errorMessage || 'Unexpected server error.',
        variant: 'destructive',
      });
      return;
    }

    await supabase.auth.refreshSession().catch(() => {});
    await retryStaffLoad?.();
    await updateSetting('ownerEmail', trimmed).catch(() => {});
    setBusy(false);
    setOwnerEmailOpen(false);
    toast({
      title: 'Owner email updated',
      description: `Primary owner email is now ${trimmed}. Use it on your next sign-in.`,
    });
    fetchStaff();
  };

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <BackButton fallback="/settings" label="Back to settings" />
          <div className="min-w-0">
            <h1 className="text-[26px] font-bold tracking-tight truncate">Users &amp; Staff</h1>
            <p className="text-sm text-muted-foreground truncate">Who can use this POS</p>
          </div>
        </div>
        {mayManageStaff && (
          <Button className="h-10 rounded-xl shrink-0 px-3 sm:px-4" onClick={() => setAddOpen(true)} aria-label="Add user">
            <UserPlus className="w-4 h-4 sm:mr-1.5" />
            <span className="hidden sm:inline">Add user</span>
          </Button>
        )}
      </div>

      {isOwner && (
        <div className="rounded-2xl bg-card border border-border p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-sm">Primary owner email</p>
            <p className="text-xs text-muted-foreground truncate">{settings.ownerEmail || user?.email}</p>
          </div>
          <Button
            variant="outline"
            className="tap-safe h-9 rounded-xl text-xs shrink-0"
            onClick={() => {
              setNextOwnerEmail(settings.ownerEmail || user?.email || '');
              setOwnerEmailOpen(true);
            }}
          >
            Change
          </Button>
        </div>
      )}

      <div className="rounded-2xl bg-card border border-border p-4 flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
          <KeyRound className="w-5 h-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-sm">Your password</p>
          <p className="text-xs text-muted-foreground truncate">{user?.email}</p>
        </div>
        <Button variant="outline" className="tap-safe h-9 rounded-xl text-xs shrink-0" onClick={() => setPasswordOpen(true)}>
          Change
        </Button>
      </div>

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
            Add your first user with the button above, or create one in Supabase → Authentication → Users.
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
              disabled={!mayManageStaff}
              className={`text-[10px] font-bold px-2 py-1 rounded-full disabled:opacity-60 tap-safe-all ${
                member.is_active ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-muted text-muted-foreground'
              }`}
            >
              {member.is_active ? 'Active' : 'Disabled'}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {ROLES.map((role) => (
              <button
                key={role.value}
                onClick={() => changeRole(member, role.value)}
                disabled={!mayChangeRoles || member.role === role.value || member.id === user?.id}
                title={member.id === user?.id ? 'You can’t change your own role' : role.hint}
                className={`min-h-[44px] rounded-xl border text-xs font-semibold transition-colors disabled:opacity-60 ${
                  member.role === role.value ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'
                }`}
              >
                {role.label}
              </button>
            ))}
          </div>

          {mayManageStaff && member.role !== 'owner' && (
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(member.can_edit_invoices)}
              onClick={() => toggleInvoiceEdit(member)}
              className="w-full flex items-center justify-between gap-3 rounded-xl border border-border/80 bg-muted/35 px-3 py-2.5 text-left min-h-[44px] hover:bg-muted/60 transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <FileEdit className="w-4 h-4 text-primary shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold">Edit settled invoices</p>
                  <p className="text-[11px] text-muted-foreground truncate">
                    Allow editing bills (only owner can delete)
                  </p>
                </div>
              </div>
              <SwitchIndicator checked={Boolean(member.can_edit_invoices)} />
            </button>
          )}

          {!mayManageStaff && member.role !== 'owner' && member.can_edit_invoices && (
            <p className="text-[11px] text-primary font-medium flex items-center gap-1.5 px-1">
              <FileEdit className="w-3.5 h-3.5 shrink-0" /> Granted permission to edit settled invoices
            </p>
          )}

          {mayManageStaff && (
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                className="tap-safe h-9 rounded-xl text-xs"
                onClick={() => { setRenaming(member); setNewName(member.full_name || ''); }}
              >
                <Pencil className="w-3.5 h-3.5 mr-1.5" /> Rename
              </Button>
              <Button
                variant="outline"
                className="tap-safe h-9 rounded-xl text-xs"
                onClick={() => sendReset(member)}
                disabled={busy || !member.email}
              >
                <Mail className="w-3.5 h-3.5 mr-1.5" /> Email reset code
              </Button>
              {isOwner && member.role !== 'owner' && member.id !== user?.id && (
                <Button
                  variant="outline"
                  className="tap-safe h-9 rounded-xl text-xs col-span-2"
                  onClick={() => { setSettingPasswordFor(member); setStaffPassword({ next: '', confirm: '' }); }}
                  disabled={busy}
                >
                  <KeyRound className="w-3.5 h-3.5 mr-1.5" /> Set new password
                </Button>
              )}
            </div>
          )}
        </div>
      ))}

      {!mayManageStaff && staff.length > 0 && (
        <p className="text-xs text-muted-foreground px-1">Only an owner can add users, change roles or deactivate accounts.</p>
      )}

      <Dialog open={addOpen} onOpenChange={(open) => { if (!open) { setAddOpen(false); setForm(EMPTY_FORM); } }}>
        <DialogContent>
          <form onSubmit={addUser} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Add a user</DialogTitle>
              <DialogDescription>
                Creates their sign-in and their staff record together. Tell them the password you set here — it
                is not emailed to them.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="staff-name">Name</Label>
                <Input
                  id="staff-name" value={form.full_name} autoComplete="off"
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                  placeholder="Priya" required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="staff-email">Email</Label>
                <Input
                  id="staff-email" type="email" value={form.email} autoComplete="off"
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="priya@example.com" required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="staff-password">Password</Label>
                <Input
                  id="staff-password" type="text" value={form.password} autoComplete="new-password"
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder={`At least ${MIN_PASSWORD} characters`} required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Role</Label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {ROLES.map((role) => (
                    <button
                      key={role.value} type="button" title={role.hint}
                      onClick={() => setForm({ ...form, role: role.value })}
                      className={`min-h-[44px] rounded-xl border text-xs font-semibold transition-colors ${
                        form.role === role.value ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'
                      }`}
                    >
                      {role.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => { setAddOpen(false); setForm(EMPTY_FORM); }}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create user'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={passwordOpen} onOpenChange={(open) => { if (!open) { setPasswordOpen(false); setPassword({ next: '', confirm: '' }); } }}>
        <DialogContent>
          <form onSubmit={changeOwnPassword} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Change your password</DialogTitle>
              <DialogDescription>You stay signed in on this device.</DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="pw-next">New password</Label>
                <Input
                  id="pw-next" type="password" value={password.next} autoComplete="new-password"
                  onChange={(e) => setPassword({ ...password, next: e.target.value })} required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pw-confirm">Confirm</Label>
                <Input
                  id="pw-confirm" type="password" value={password.confirm} autoComplete="new-password"
                  onChange={(e) => setPassword({ ...password, confirm: e.target.value })} required
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPasswordOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(settingPasswordFor)} onOpenChange={(open) => { if (!open) closeStaffPassword(); }}>
        <DialogContent>
          <form onSubmit={setPasswordForStaff} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Set password for {settingPasswordFor?.full_name || settingPasswordFor?.email}</DialogTitle>
              <DialogDescription>
                Takes effect immediately — no email code needed. Tell them the new password yourself; it isn’t emailed.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="staff-pw-next">New password</Label>
                <Input
                  id="staff-pw-next" type="password" value={staffPassword.next} autoComplete="new-password"
                  onChange={(e) => setStaffPassword({ ...staffPassword, next: e.target.value })}
                  placeholder={`At least ${MIN_PASSWORD} characters`} required autoFocus
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="staff-pw-confirm">Confirm</Label>
                <Input
                  id="staff-pw-confirm" type="password" value={staffPassword.confirm} autoComplete="new-password"
                  onChange={(e) => setStaffPassword({ ...staffPassword, confirm: e.target.value })} required
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={closeStaffPassword}>Cancel</Button>
              <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Set password'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(renaming)} onOpenChange={(open) => { if (!open) setRenaming(null); }}>
        <DialogContent>
          <form onSubmit={saveName} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Rename {renaming?.email}</DialogTitle>
              <DialogDescription>Changes the name shown in this app, not their sign-in address.</DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="rename-input">Name</Label>
              <Input id="rename-input" value={newName} onChange={(e) => setNewName(e.target.value)} autoFocus />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRenaming(null)}>Cancel</Button>
              <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save name'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={ownerEmailOpen} onOpenChange={(open) => { if (!open) setOwnerEmailOpen(false); }}>
        <DialogContent>
          <form onSubmit={changeOwnerEmail} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Change primary owner email</DialogTitle>
              <DialogDescription>
                Updates your owner sign-in email immediately across authentication, staff records, and restaurant settings.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="owner-email-input">Owner email</Label>
              <Input
                id="owner-email-input"
                type="email"
                inputMode="email"
                autoCapitalize="none"
                autoCorrect="off"
                value={nextOwnerEmail}
                onChange={(e) => setNextOwnerEmail(e.target.value)}
                placeholder="owner@your-restaurant.com"
                required
                autoFocus
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOwnerEmailOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={busy}>{busy ? 'Updating…' : 'Save owner email'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
};

export default StaffSettings;
