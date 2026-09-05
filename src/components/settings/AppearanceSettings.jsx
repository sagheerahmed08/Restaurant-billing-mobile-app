import React from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, Moon, Sun, Palette, Check } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/use-toast';
import { useShopSettings } from '@/contexts/ShopSettingsContext';

const THEMES = [
  { name: 'Default', value: 'default', swatch: 'bg-blue-500' },
  { name: 'Forest Green', value: 'green', swatch: 'bg-green-500' },
  { name: 'Royal Purple', value: 'purple', swatch: 'bg-purple-500' },
  { name: 'Sunset Orange', value: 'orange', swatch: 'bg-orange-500' },
];

const AppearanceSettings = () => {
  const navigate = useNavigate();
  const { settings, updateSetting } = useShopSettings();
  const { toast } = useToast();

  const toggleDarkMode = () => {
    const next = !settings.darkMode;
    updateSetting('darkMode', next);
    toast({ title: 'Appearance Updated', description: `Switched to ${next ? 'Dark' : 'Light'} Mode.` });
  };

  const chooseTheme = (value) => {
    updateSetting('theme', value);
    toast({ title: 'Theme Changed', description: `${THEMES.find((t) => t.value === value)?.name} applied.` });
  };

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
      <div className="flex items-center gap-3">
        <button onClick={() => navigate('/settings')} aria-label="Back to settings" className="w-10 h-10 rounded-full bg-card border border-border flex items-center justify-center shadow-sm">
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <h1 className="text-[26px] font-bold tracking-tight">App Preferences</h1>
          <p className="text-sm text-muted-foreground">Theme and appearance</p>
        </div>
      </div>

      <div className="rounded-2xl bg-card border border-border p-4">
        <button
          onClick={toggleDarkMode}
          className="w-full flex items-center justify-between min-h-[44px]"
          aria-pressed={settings.darkMode}
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              {settings.darkMode ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
            </div>
            <div className="text-left">
              <p className="font-semibold text-sm">Dark Mode</p>
              <p className="text-xs text-muted-foreground">{settings.darkMode ? 'On' : 'Off'}</p>
            </div>
          </div>
          <span className={`w-12 h-7 rounded-full p-1 transition-colors ${settings.darkMode ? 'bg-primary' : 'bg-muted'}`}>
            <span className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${settings.darkMode ? 'translate-x-5' : ''}`} />
          </span>
        </button>
      </div>

      <div className="rounded-2xl bg-card border border-border p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Palette className="w-5 h-5 text-primary" />
          <Label className="text-base font-semibold">Theme Color</Label>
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
    </motion.div>
  );
};

export default AppearanceSettings;
