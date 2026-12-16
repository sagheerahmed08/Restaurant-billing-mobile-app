import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Moon, Sun, Palette, Check } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { SwitchIndicator } from '@/components/ui/switch';
import { useToast } from '@/components/ui/use-toast';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { useAuth } from '@/contexts/AuthContext';
import { tapLight } from '@/lib/haptics';
import BackButton from '@/components/shared/BackButton';

const THEMES = [
  { name: 'Default', value: 'default', swatch: 'bg-blue-500' },
  { name: 'Forest Green', value: 'green', swatch: 'bg-green-500' },
  { name: 'Royal Purple', value: 'purple', swatch: 'bg-purple-500' },
  { name: 'Sunset Orange', value: 'orange', swatch: 'bg-orange-500' },
];

const AppearanceSettings = () => {
  const { settings, updateSetting } = useShopSettings();
  const { authRequired, can } = useAuth();
  const canEditShopTheme = !authRequired || can('settings.shop');
  const { toast } = useToast();

  const toggleDarkMode = () => {
    tapLight();
    const next = !settings.darkMode;
    updateSetting('darkMode', next);
    toast({ title: 'Appearance Updated', description: `Switched to ${next ? 'Dark' : 'Light'} Mode on this device.` });
  };

  const chooseTheme = async (value) => {
    if (!canEditShopTheme) {
      toast({
        title: 'Manager or Owner only',
        description: 'Theme Color is shared across all terminals.',
        variant: 'destructive',
      });
      return;
    }
    const res = await updateSetting('theme', value);
    if (res && !res.ok) {
      toast({
        title: 'Couldn’t save theme',
        description: res.error?.message || 'Permission denied.',
        variant: 'destructive',
      });
      return;
    }
    toast({ title: 'Theme Changed', description: `${THEMES.find((t) => t.value === value)?.name} applied.` });
  };

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
      <div className="flex items-center gap-3">
        <BackButton fallback="/settings" label="Back to settings" />
        <div>
          <h1 className="text-[26px] font-bold tracking-tight">App Preferences</h1>
          <p className="text-sm text-muted-foreground">Theme and appearance</p>
        </div>
      </div>

      <div className="rounded-2xl bg-card border border-border p-4">
        <motion.button
          type="button"
          role="switch"
          aria-checked={!!settings.darkMode}
          whileTap={{ scale: 0.985 }}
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
          {!canEditShopTheme && (
            <span className="ml-auto text-[11px] font-medium text-muted-foreground">Owner / Manager only</span>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {THEMES.map((theme) => {
            const active = (settings.theme || 'default') === theme.value;
            return (
              <button
                key={theme.value}
                onClick={() => chooseTheme(theme.value)}
                aria-pressed={active}
                disabled={!canEditShopTheme}
                className={`flex items-center gap-2 px-3 min-h-[44px] rounded-xl border transition-colors disabled:opacity-55 disabled:cursor-not-allowed ${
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
    </motion.div>
  );
};

export default AppearanceSettings;
