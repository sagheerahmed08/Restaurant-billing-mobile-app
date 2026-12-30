import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  Store, CreditCard, SlidersHorizontal, Printer, Users, LifeBuoy,
  ChevronRight, ClipboardList, UserRound, BarChart3, Lock, LogOut, KeyRound, ShieldCheck,
  Mail, Copy, Check,
} from 'lucide-react';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import OfflineCacheCard from '@/components/settings/OfflineCacheCard';

const SUPPORT_EMAIL = import.meta.env.VITE_SUPPORT_EMAIL || 'team@digitizes.shop';

// `blocked` rows are features the spec asks for that have no backend yet. They
// say so plainly rather than pretending to work — see README for what's missing.
const MANAGE = [
  { to: '/orders', icon: ClipboardList, label: 'Orders & Invoices', description: 'Every order, searchable and filterable' },
  { to: '/customers', icon: UserRound, label: 'Customers', description: 'Contacts, spend and order history', capability: 'customers.manage' },
  { to: '/reports', icon: BarChart3, label: 'Reports', description: 'Sales, payments and top items', capability: 'reports.view' },
  { to: '/settings/audit', icon: ShieldCheck, label: 'Audit Logs', description: 'Sign-ins, PIN locks, and invoice edits', capability: 'audit.view' },
];

const CONFIGURE = [
  { to: '/settings/account', icon: KeyRound, label: 'My Account', description: 'Sign-in account and shared-device POS PIN' },
  { to: '/settings/restaurant', icon: Store, label: 'Restaurant Details', description: 'Name, address, tax and invoice fields', capability: 'settings.shop' },
  { to: '/settings/payments', icon: CreditCard, label: 'Payment Methods', description: 'Choose what appears at settlement', capability: 'settings.shop' },
  { to: '/settings/appearance', icon: SlidersHorizontal, label: 'App Preferences', description: 'Dark mode, theme colour & start page' },
  { to: '/settings/staff', icon: Users, label: 'Users & Staff', description: 'Roles and access for your team', capability: 'staff.view' },
  { to: '/settings/printer', icon: Printer, label: 'Printer Settings', description: 'Paper size, copies and test print', capability: 'settings.shop' },
];

const Row = ({ item, onNavigate }) => {
  const Icon = item.icon;
  const disabled = Boolean(item.blocked);
  return (
    <button
      onClick={() => !disabled && onNavigate(item.to)}
      disabled={disabled}
      className="w-full flex items-center gap-3 p-4 min-h-[44px] text-left disabled:opacity-60 active:bg-muted/40 transition-colors"
    >
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${disabled ? 'bg-muted text-muted-foreground' : 'bg-primary/10 text-primary'}`}>
        <Icon className="w-5 h-5" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-semibold text-sm">{item.label}</p>
        <p className="text-xs text-muted-foreground truncate">{item.description}</p>
      </div>
      {disabled ? <Lock className="w-4 h-4 text-muted-foreground shrink-0" /> : <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />}
    </button>
  );
};

const Settings = () => {
  const navigate = useNavigate();
  const { settings } = useShopSettings();
  const { session, staff, signOut, can, role } = useAuth();
  const { toast } = useToast();
  const [signingOut, setSigningOut] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [supportNote, setSupportNote] = useState('');
  const [copiedSupport, setCopiedSupport] = useState(false);

  const supportSubject = `digidine POS Support — ${settings.shopName || 'Restaurant'}`;
  const supportDetails = [
    `Restaurant: ${settings.shopName || 'N/A'}`,
    `Account: ${staff?.email || 'N/A'}`,
    `Role: ${role || 'N/A'}`,
    supportNote.trim() ? `\nIssue / Message:\n${supportNote.trim()}` : '',
  ].filter(Boolean).join('\n');

  const mailtoHref = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(supportSubject)}&body=${encodeURIComponent(supportDetails)}`;

  const copySupportEmail = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(SUPPORT_EMAIL);
      } else {
        const el = document.createElement('textarea');
        el.value = SUPPORT_EMAIL;
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      }
      setCopiedSupport(true);
      toast({ title: 'Email copied', description: SUPPORT_EMAIL });
      setTimeout(() => setCopiedSupport(false), 2000);
    } catch {
      toast({ title: 'Copy failed', description: `Please email ${SUPPORT_EMAIL}`, variant: 'destructive' });
    }
  };

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
    }
  };

  const allowed = (items) => items.filter(
    (item) => !item.capability || (role && can(item.capability)),
  );
  const manageRows = allowed(MANAGE);
  const configureRows = allowed(CONFIGURE);

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
      <div>
        <h1 className="text-[26px] font-bold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          {staff
            ? `Signed in as ${staff.full_name || staff.email} · ${staff.role}`
            : `Manage ${settings.shopName || 'your restaurant'}`}
        </p>
      </div>

      <div>
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide px-1 mb-2">Manage</p>
        <div className="rounded-2xl bg-card border border-border divide-y divide-border overflow-hidden">
          {manageRows.map((item) => <Row key={item.label} item={item} onNavigate={navigate} />)}
        </div>
      </div>

      <div>
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide px-1 mb-2">Configure</p>
        <div className="rounded-2xl bg-card border border-border divide-y divide-border overflow-hidden">
          {configureRows.map((item) => <Row key={item.label} item={item} onNavigate={navigate} />)}
        </div>
      </div>

      <OfflineCacheCard />

      <div>
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide px-1 mb-2">Support</p>
        <div className="rounded-2xl bg-card border border-border overflow-hidden">
          <button
            type="button"
            onClick={() => setSupportOpen(true)}
            className="w-full flex items-center gap-3 p-4 min-h-[44px] text-left active:bg-muted/40 transition-colors"
          >
            <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <LifeBuoy className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-sm">Help &amp; Support</p>
              <p className="text-xs text-muted-foreground truncate">{SUPPORT_EMAIL}</p>
            </div>
            <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
          </button>
        </div>
      </div>

      <Dialog open={supportOpen} onOpenChange={setSupportOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <LifeBuoy className="w-5 h-5 text-primary" />
              Help &amp; Support
            </DialogTitle>
            <DialogDescription>
              Reach our support team directly at <span className="font-medium text-foreground">{SUPPORT_EMAIL}</span>.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2.5">
              <span className="text-sm font-mono truncate">{SUPPORT_EMAIL}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 shrink-0 rounded-lg"
                onClick={copySupportEmail}
              >
                {copiedSupport ? <Check className="w-4 h-4 mr-1.5 text-emerald-600" /> : <Copy className="w-4 h-4 mr-1.5" />}
                {copiedSupport ? 'Copied' : 'Copy'}
              </Button>
            </div>

            <div>
              <Label htmlFor="support-note" className="text-xs">Describe your issue (optional)</Label>
              <textarea
                id="support-note"
                rows={3}
                value={supportNote}
                onChange={(e) => setSupportNote(e.target.value)}
                placeholder="Tell us what happened or what you need help with…"
                className="mt-1.5 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="outline" className="h-11 rounded-xl" onClick={() => setSupportOpen(false)}>
              Close
            </Button>
            <a
              href={mailtoHref}
              className="inline-flex items-center justify-center h-11 px-4 rounded-xl bg-primary text-primary-foreground font-medium text-sm hover:bg-primary/90 transition-colors"
            >
              <Mail className="w-4 h-4 mr-2" />
              Open Email App
            </a>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {session && (
        <motion.button
          type="button"
          disabled={signingOut}
          onClick={handleSignOut}
          className="w-full rounded-2xl bg-card border border-border p-4 flex items-center gap-3 min-h-[44px] text-destructive active:bg-destructive/5 transition-colors disabled:opacity-60 group"
        >
          <motion.div
            animate={signingOut ? { x: [0, 3, 0] } : { x: 0 }}
            transition={{ duration: 0.6, repeat: signingOut ? Infinity : 0 }}
            className="w-10 h-10 rounded-xl bg-destructive/10 flex items-center justify-center shrink-0"
          >
            <LogOut className="w-5 h-5" />
          </motion.div>
          <span className="font-semibold text-sm">
            {signingOut ? 'Signing out…' : 'Logout'}
          </span>
        </motion.button>
      )}
    </motion.div>
  );
};

export default Settings;
