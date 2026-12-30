import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Moon, Sun, Palette, Check, LayoutDashboard, Utensils, CookingPot, Compass } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { SwitchIndicator } from '@/components/ui/switch';
import { useToast } from '@/components/ui/use-toast';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { DEFAULT_OPENING_PAGES, normalizeDefaultPage } from '@/lib/defaultPage';
import { tapLight } from '@/lib/haptics';
import BackButton from '@/components/shared/BackButton';

const PAGE_ICONS = {
  dashboard: LayoutDashboard,
  dine_in: Utensils,
  takeaway: CookingPot,
};

const THEMES = [
  { name: 'Default', value: 'default', swatch: 'bg-blue-500' },
  { name: 'Forest Green', value: 'green', swatch: 'bg-green-500' },
  { name: 'Royal Purple', value: 'purple', swatch: 'bg-purple-500' },
  { name: 'Sunset Orange', value: 'orange', swatch: 'bg-orange-500' },
];

const AppearanceSettings = () => {
  const { settings, updateSetting } = useShopSettings();
  const { toast } = useToast();

  const toggleDarkMode = () => {
    tapLight();
    const next = !settings.darkMode;
    updateSetting('darkMode', next);
    toast({ title: 'Appearance Updated', description: `Switched to ${next ? 'Dark' : 'Light'} Mode for your account.` });
  };

  const chooseTheme = async (value) => {
    tapLight();
    const res = await updateSetting('theme', value);
    if (res && !res.ok) {
      toast({
        title: 'Couldn’t save theme',
        description: res.error?.message || 'Unable to save theme preference.',
        variant: 'destructive',
      });
      return;
    }
    toast({ title: 'Theme Changed', description: `${THEMES.find((t) => t.value === value)?.name} applied for your account.` });
  };

  const activeDefaultPage = normalizeDefaultPage(settings.defaultPage);

  const chooseDefaultPage = async (value) => {
    tapLight();
    const res = await updateSetting('defaultPage', value);
    if (res && !res.ok) {
      toast({
        title: 'Couldn’t save start page',
        description: res.error?.message || 'Unable to save default opening page.',
        variant: 'destructive',
      });
      return;
    }
    const label = DEFAULT_OPENING_PAGES.find((p) => p.value === value)?.label || 'Dashboard';
    toast({
      title: 'Default Opening Page Updated',
      description: `App will open on ${label} for your account on this device.`,
    });
  };

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
      <div className="flex items-center gap-3">
        <BackButton fallback="/settings" label="Back to settings" />
        <div>
          <h1 className="text-[26px] font-bold tracking-tight">App Preferences</h1>
          <p className="text-sm text-muted-foreground">Theme, appearance &amp; start page</p>
        </div>
      </div>

      <div className="rounded-2xl bg-card border border-border p-4">
        <motion.button
          type="button"
          role="switch"
          aria-checked={!!settings.darkMode}
          onClick={toggleDarkMode}
          className="w-full flex items-center justify-between min-h-[44px]"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center overflow-hidden">
              <AnimatePresence mode="wait" initial={false}>
                {settings.darkMode ? (
                  <motion.span
                    key="moon"
                    initial={{ rotate: -45, scale: 0.6, opacity: 0 }}
                    animate={{ rotate: 0, scale: 1, opacity: 1 }}
                    exit={{ rotate: 45, scale: 0.6, opacity: 0 }}
                    transition={{ duration: 0.18 }}
                  >
                    <Moon className="w-5 h-5" />
                  </motion.span>
                ) : (
                  <motion.span
                    key="sun"
                    initial={{ rotate: 45, scale: 0.6, opacity: 0 }}
                    animate={{ rotate: 0, scale: 1, opacity: 1 }}
                    exit={{ rotate: -45, scale: 0.6, opacity: 0 }}
                    transition={{ duration: 0.18 }}
                  >
                    <Sun className="w-5 h-5" />
                  </motion.span>
                )}
              </AnimatePresence>
            </div>
            <div className="text-left">
              <p className="font-semibold text-sm">Dark Mode</p>
              <p className="text-xs text-muted-foreground">{settings.darkMode ? 'On' : 'Off'}</p>
            </div>
          </div>
          <SwitchIndicator checked={!!settings.darkMode} />
        </motion.button>
      </div>

      <div className="rounded-2xl bg-card border border-border p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Palette className="w-5 h-5 text-primary" />
          <Label className="text-base font-semibold">Theme Color</Label>
          <span className="ml-auto text-[11px] font-medium text-muted-foreground">Personal</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {THEMES.map((theme) => {
            const active = (settings.theme || 'default') === theme.value;
            return (
              <button
                key={theme.value}
                onClick={() => chooseTheme(theme.value)}
                aria-pressed={active}
                className={`flex items-center gap-2 px-3 min-h-[44px] rounded-xl border transition-colors ${
                  active ? 'border-primary bg-primary/10 ring-1 ring-primary' : 'border-border'
                }`}
              >
                <span className={`w-4 h-4 rounded-full ${theme.swatch}`} />
                <span className="text-sm font-medium flex-1 text-left">{theme.name}</span>
                {active && <Check className="w-4 h-4 text-primary" />}
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-2xl bg-card border border-border p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Compass className="w-5 h-5 text-primary" />
          <Label className="text-base font-semibold">Default Opening Page</Label>
          <span className="ml-auto text-[11px] font-medium text-muted-foreground">This device</span>
        </div>
        <div className="grid gap-2.5">
          {DEFAULT_OPENING_PAGES.map((page) => {
            const active = activeDefaultPage === page.value;
            const Icon = PAGE_ICONS[page.value] || LayoutDashboard;
            return (
              <button
                key={page.value}
                type="button"
                onClick={() => chooseDefaultPage(page.value)}
                aria-pressed={active}
                className={`w-full flex items-center gap-3 px-3.5 py-3 min-h-[52px] rounded-xl border text-left transition-colors ${
                  active ? 'border-primary bg-primary/10 ring-1 ring-primary' : 'border-border hover:bg-muted/40'
                }`}
              >
                <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                  active ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
                }`}>
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold leading-snug">{page.label}</p>
                  <p className="text-xs text-muted-foreground truncate">{page.description}</p>
                </div>
                {active && <Check className="w-4 h-4 text-primary shrink-0" />}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">
          Opens automatically to the selected screen when you launch or sign in.
        </p>
      </div>
    </motion.div>
  );
};

export default AppearanceSettings;
