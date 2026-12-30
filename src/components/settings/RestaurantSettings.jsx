import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { MessageCircle, PlusCircle, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/use-toast';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import BackButton from '@/components/shared/BackButton';

const currencies = [
  { name: 'USD', symbol: '$' },
  { name: 'EUR', symbol: '€' },
  { name: 'GBP', symbol: '£' },
  { name: 'INR', symbol: '₹' },
  { name: 'JPY', symbol: '¥' },
];

const RestaurantSettings = () => {
  const { settings, updateSetting, loading } = useShopSettings();
  const { toast } = useToast();
  const [formData, setFormData] = useState(settings);
  const [customFieldKey, setCustomFieldKey] = useState('');
  const [customFieldValue, setCustomFieldValue] = useState('');
  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (!loading) {
      setFormData({
        ...settings,
        customFields: settings.customFields && typeof settings.customFields === 'object' ? settings.customFields : {},
      });
    }
  }, [settings, loading]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
  };

  const handleCurrencyChange = (e) => {
    setFormData((prev) => ({ ...prev, currency: currencies.find((c) => c.name === e.target.value) }));
  };

  const handleTaxRateChange = (e) => {
    const value = parseFloat(e.target.value);
    if (!isNaN(value) && value >= 0 && value <= 100) {
      setFormData((prev) => ({ ...prev, taxRate: value / 100 }));
    } else if (e.target.value === '') {
      setFormData((prev) => ({ ...prev, taxRate: 0 }));
    }
  };

  const handleAddCustomField = () => {
    if (!customFieldKey.trim() || !customFieldValue.trim()) {
      toast({ title: 'Error', description: 'Custom field name and value cannot be empty.', variant: 'destructive' });
      return;
    }
    setFormData((prev) => ({
      ...prev,
      customFields: { ...(prev.customFields || {}), [customFieldKey.trim()]: customFieldValue.trim() },
    }));
    setCustomFieldKey('');
    setCustomFieldValue('');
  };

  const handleRemoveCustomField = (keyToRemove) => {
    setFormData((prev) => {
      const { [keyToRemove]: _removed, ...rest } = prev.customFields || {};
      return { ...prev, customFields: rest };
    });
  };

  const [saving, setSaving] = useState(false);

  // Restaurant name is mandatory on every invoice; contact/tax fields are optional.
  const validate = () => {
    const next = {};
    if (!formData.shopName?.trim()) next.shopName = 'Restaurant name is required.';
    const trimmedEmail = String(formData.email || '').trim();
    if (trimmedEmail && !/^\S+@\S+\.\S+$/.test(trimmedEmail)) next.email = 'Enter a valid email address.';
    const waId = String(formData.whatsappPhoneNumberId || '').trim();
    if (waId && !/^\d+$/.test(waId)) next.whatsappPhoneNumberId = 'Phone Number ID must contain digits only.';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (!validate()) {
      toast({ title: 'Check the form', description: 'Some fields need attention.', variant: 'destructive' });
      return;
    }
    const cleanCustomFields = Object.fromEntries(
      Object.entries(formData.customFields && typeof formData.customFields === 'object' ? formData.customFields : {})
        .map(([k, v]) => [String(k || '').trim(), String(v ?? '').trim()])
        .filter(([k, v]) => Boolean(k && v)),
    );
    const dataToSave = {
      ...formData,
      shopName: formData.shopName.trim(),
      gstNo: String(formData.gstNo || '').trim(),
      address: String(formData.address || '').trim(),
      phone: String(formData.phone || '').trim(),
      email: String(formData.email || '').trim(),
      footerMessage: String(formData.footerMessage ?? '').trim(),
      whatsappPhoneNumberId: String(formData.whatsappPhoneNumberId || '').trim(),
      whatsappTemplateName: String(formData.whatsappTemplateName || '').trim(),
      customFields: cleanCustomFields,
    };

    const changedKeys = Object.keys(dataToSave).filter(
      (key) => JSON.stringify(settings[key]) !== JSON.stringify(dataToSave[key]),
    );
    if (changedKeys.length === 0) {
      toast({ title: 'No changes', description: 'Settings are already up to date.' });
      return;
    }

    // Both `customFields` and `footerMessage` persist into `custom_fields`, so
    // flush `customFields` + `footerMessage` sequentially if both changed cleanly.
    const keysToPersist = (changedKeys.includes('customFields') && changedKeys.includes('footerMessage'))
      ? changedKeys.filter((k) => k !== 'footerMessage')
      : changedKeys;

    setSaving(true);
    let results;
    if (changedKeys.includes('customFields') && changedKeys.includes('footerMessage')) {
      // Ensure both are reflected in context state before persisting custom_fields once.
      await updateSetting('footerMessage', dataToSave.footerMessage);
      results = await Promise.all(keysToPersist.map((key) => updateSetting(key, dataToSave[key])));
    } else {
      results = await Promise.all(keysToPersist.map((key) => updateSetting(key, dataToSave[key])));
    }
    setSaving(false);

    const failed = results.find((res) => res && !res.ok);
    if (failed) {
      toast({
        title: 'Couldn’t save settings',
        description: failed.error?.message || 'Only owners or managers can update shop settings.',
        variant: 'destructive',
      });
      return;
    }
    toast({ title: 'Settings Saved', description: 'These details now appear on new invoices.' });
  };

  if (loading) {
    return <div className="space-y-3">{[1, 2, 3].map((n) => <div key={n} className="h-16 rounded-2xl bg-muted animate-pulse" />)}</div>;
  }

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
      <div className="flex items-center gap-3">
        <BackButton fallback="/settings" label="Back to settings" />
        <div>
          <h1 className="text-[26px] font-bold tracking-tight">Restaurant Details</h1>
          <p className="text-sm text-muted-foreground">Shown on every invoice</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="rounded-2xl bg-card border border-border p-4 space-y-4">
          <div>
            <Label htmlFor="shopName">
              Restaurant Name <span className="text-destructive">*</span>
            </Label>
            <Input id="shopName" name="shopName" required value={formData.shopName || ''} onChange={handleChange} placeholder="Required on every bill" className="mt-1" />
            {errors.shopName && <p className="text-xs text-destructive mt-1">{errors.shopName}</p>}
          </div>
          <div>
            <Label htmlFor="gstNo">GST / Tax Number</Label>
            <Input id="gstNo" name="gstNo" value={formData.gstNo || ''} onChange={handleChange} placeholder="Optional (hidden on bill if blank)" className="mt-1" />
          </div>
          <div>
            <Label htmlFor="address">Address</Label>
            <Input id="address" name="address" value={formData.address || ''} onChange={handleChange} placeholder="Optional (hidden on bill if blank)" className="mt-1" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="phone">Phone Number</Label>
              <Input id="phone" name="phone" value={formData.phone || ''} onChange={handleChange} placeholder="Optional" className="mt-1" inputMode="tel" />
            </div>
            <div>
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" name="email" value={formData.email || ''} onChange={handleChange} placeholder="Optional" className="mt-1" />
              {errors.email && <p className="text-xs text-destructive mt-1">{errors.email}</p>}
            </div>
          </div>
          <div>
            <Label htmlFor="footerMessage">Invoice Footer Message</Label>
            <Input
              id="footerMessage"
              name="footerMessage"
              value={formData.footerMessage ?? ''}
              onChange={handleChange}
              placeholder="Thank you for dining with us! (leave blank to hide)"
              className="mt-1"
            />
          </div>
        </div>

        <div className="rounded-2xl bg-card border border-border p-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="currency">Currency</Label>
              <select
                id="currency"
                value={formData.currency?.name || ''}
                onChange={handleCurrencyChange}
                className="mt-1 w-full h-10 px-3 border border-border rounded-md bg-background"
              >
                {currencies.map((c) => <option key={c.name} value={c.name}>{c.name} ({c.symbol})</option>)}
              </select>
            </div>
            <div>
              <Label htmlFor="taxRate">Tax Rate (%)</Label>
              <Input
                id="taxRate" type="number" min="0" max="100" step="0.01"
                value={((formData.taxRate || 0) * 100).toFixed(2)}
                onChange={handleTaxRateChange}
                className="mt-1"
              />
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-card border border-border p-4 space-y-4">
          <div className="flex items-center gap-2">
            <MessageCircle className="h-5 w-5 text-primary" />
            <Label className="text-base font-semibold">WhatsApp Bill Sending</Label>
          </div>
          <p className="text-xs text-muted-foreground">
            Requires a Meta WhatsApp Business Platform account. The access token is configured separately as a secret
            on the send-whatsapp-bill Supabase Edge Function, never here.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="whatsappPhoneNumberId">Phone Number ID</Label>
              <Input id="whatsappPhoneNumberId" name="whatsappPhoneNumberId" value={formData.whatsappPhoneNumberId || ''} onChange={handleChange} placeholder="e.g. 123456789012345" className="mt-1" />
              {errors.whatsappPhoneNumberId && <p className="text-xs text-destructive mt-1">{errors.whatsappPhoneNumberId}</p>}
            </div>
            <div>
              <Label htmlFor="whatsappTemplateName">Template Name</Label>
              <Input id="whatsappTemplateName" name="whatsappTemplateName" value={formData.whatsappTemplateName || ''} onChange={handleChange} placeholder="bill_notification" className="mt-1" />
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-card border border-border p-4 space-y-3">
          <Label className="text-base font-semibold">Custom Invoice Fields</Label>
          {Object.entries(formData.customFields || {}).map(([key, value]) => (
            <div key={key} className="flex items-center gap-2">
              <Input value={key} readOnly className="flex-1 font-medium" />
              <Input value={value} readOnly className="flex-1" />
              <Button type="button" variant="destructive" size="icon" onClick={() => handleRemoveCustomField(key)} aria-label={`Remove ${key}`}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <Label htmlFor="customFieldKey" className="text-xs">Field Name</Label>
              <Input id="customFieldKey" value={customFieldKey} onChange={(e) => setCustomFieldKey(e.target.value)} placeholder="e.g. Website" className="mt-1" />
            </div>
            <div className="flex-1">
              <Label htmlFor="customFieldValue" className="text-xs">Field Value</Label>
              <Input id="customFieldValue" value={customFieldValue} onChange={(e) => setCustomFieldValue(e.target.value)} placeholder="e.g. example.com" className="mt-1" />
            </div>
            <Button type="button" variant="outline" size="icon" onClick={handleAddCustomField} aria-label="Add custom field">
              <PlusCircle className="h-5 w-5" />
            </Button>
          </div>
        </div>

        <Button type="submit" disabled={saving} className="w-full h-12">
          {saving ? 'Saving…' : 'Save Settings'}
        </Button>
      </form>
    </motion.div>
  );
};

export default RestaurantSettings;
