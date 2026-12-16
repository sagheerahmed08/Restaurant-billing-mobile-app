import React, { useRef } from 'react';
import { motion } from 'framer-motion';
import { Printer, Ruler, Type, Copy, Zap, RotateCcw, Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/use-toast';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { usePrinterSettings, PAPER_SIZES, FONT_SCALES } from '@/hooks/usePrinterSettings';
import { useAppPrint } from '@/lib/print';
import BackButton from '@/components/shared/BackButton';
import Invoice from '@/components/Invoice';

// A fixed sample so the test print exercises the layout - a long name to check
// wrapping, a variant, and multiple lines - without touching real orders.
const SAMPLE_ITEMS = [
  { id: 's1', item_name: 'Chicken Biryani', variant_name: 'Full', unit_price: 240, quantity: 2, total_price: 480 },
  { id: 's2', item_name: 'Masala Dosa', variant_name: null, unit_price: 80, quantity: 1, total_price: 80 },
  { id: 's3', item_name: 'Fresh Lime Soda Sweet And Salted', variant_name: null, unit_price: 60, quantity: 3, total_price: 180 },
];

const PrinterSettings = () => {
  const { toast } = useToast();
  const { settings } = useShopSettings();
  const { printer, update, reset } = usePrinterSettings();
  const testRef = useRef();
  const printTest = useAppPrint(testRef);

  const subtotal = SAMPLE_ITEMS.reduce((sum, i) => sum + i.total_price, 0);
  const tax = subtotal * (settings.taxRate || 0);

  const runTestPrint = () => {
    printTest();
    toast({ title: 'Test receipt sent', description: 'Check alignment and margins on the paper.' });
  };

  const Option = ({ active, onClick, label, hint }) => (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`flex-1 min-w-0 rounded-xl border px-3 py-2.5 text-left transition-colors min-h-[44px] ${
        active ? 'border-primary bg-primary/10 ring-1 ring-primary' : 'border-border'
      }`}
    >
      <p className={`text-sm font-semibold truncate ${active ? 'text-primary' : ''}`}>{label}</p>
      {hint && <p className="text-[11px] text-muted-foreground truncate">{hint}</p>}
    </button>
  );

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
      <div className="flex items-center gap-3">
        <BackButton fallback="/settings" label="Back to settings" />
        <div>
          <h1 className="text-[26px] font-bold tracking-tight">Printer Settings</h1>
          <p className="text-sm text-muted-foreground">Applies to this device only</p>
        </div>
      </div>

      <section className="rounded-2xl bg-card border border-border p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Ruler className="w-4 h-4 text-primary" />
          <Label className="text-sm font-bold">Paper Size</Label>
        </div>
        <div className="flex gap-2">
          {PAPER_SIZES.map((size) => (
            <Option
              key={size.value}
              active={printer.paperSize === size.value}
              onClick={() => update({ paperSize: size.value })}
              label={size.label}
              hint={size.hint}
            />
          ))}
        </div>
      </section>

      <section className="rounded-2xl bg-card border border-border p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Type className="w-4 h-4 text-primary" />
          <Label className="text-sm font-bold">Text Size</Label>
        </div>
        <div className="flex gap-2">
          {FONT_SCALES.map((scale) => (
            <Option
              key={scale.value}
              active={printer.fontScale === scale.value}
              onClick={() => update({ fontScale: scale.value })}
              label={scale.label}
            />
          ))}
        </div>
      </section>

      <section className="rounded-2xl bg-card border border-border p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Copy className="w-4 h-4 text-primary" />
          <Label className="text-sm font-bold">Copies</Label>
          <span className="text-xs text-muted-foreground ml-auto">
            e.g. one for the customer, one for the kitchen
          </span>
        </div>
        <div className="flex gap-2">
          {[1, 2, 3].map((n) => (
            <Option
              key={n}
              active={printer.copies === n}
              onClick={() => update({ copies: n })}
              label={`${n} cop${n === 1 ? 'y' : 'ies'}`}
            />
          ))}
        </div>
      </section>

      <section className="rounded-2xl bg-card border border-border p-4">
        <motion.button
          type="button"
          role="switch"
          aria-checked={!!printer.autoPrint}
          whileTap={{ scale: 0.985 }}
          onClick={() => update({ autoPrint: !printer.autoPrint })}
          className="w-full flex items-center justify-between min-h-[44px] gap-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            <motion.div
              animate={{ scale: printer.autoPrint ? [1, 1.12, 1] : 1 }}
              transition={{ duration: 0.25 }}
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                printer.autoPrint ? 'bg-primary/15 text-primary' : 'bg-primary/10 text-primary/70'
              }`}
            >
              <Zap className="w-5 h-5" />
            </motion.div>
            <div className="text-left min-w-0">
              <p className="font-semibold text-sm">Print on settle</p>
              <p className="text-xs text-muted-foreground">
                Send the bill automatically when an order is paid
              </p>
            </div>
          </div>
          <span className={`w-12 h-7 rounded-full p-1 shrink-0 flex items-center transition-colors ${printer.autoPrint ? 'bg-primary justify-end' : 'bg-muted justify-start'}`}>
            <motion.span
              layout
              transition={{ type: 'spring', stiffness: 520, damping: 32 }}
              className="block w-5 h-5 rounded-full bg-white shadow"
            />
          </span>
        </motion.button>
      </section>

      <div className="space-y-2">
        <Button className="w-full h-12 rounded-xl" onClick={runTestPrint}>
          <Printer className="w-4 h-4 mr-2" /> Print Test Receipt
        </Button>
        <Button variant="outline" className="w-full h-11 rounded-xl" onClick={() => { reset(); toast({ title: 'Printer settings reset' }); }}>
          <RotateCcw className="w-4 h-4 mr-2" /> Reset to defaults
        </Button>
      </div>

      <p className="text-xs text-muted-foreground flex items-start gap-2 px-1">
        <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
        <span>
          Which printer is used is chosen in your device's print dialog, not here.
          These settings control what the app sends to it.
        </span>
      </p>

      {/* The sample receipt lives off screen purely to hold the print ref. */}
      <div style={{ display: 'none' }} aria-hidden="true">
        <Invoice
          ref={testRef}
          items={SAMPLE_ITEMS}
          customerInfo={{ name: 'Test Customer', phone: '9000000000' }}
          tableName="Table 1"
          orderType="dine_in"
          subtotal={subtotal}
          discount={0}
          tax={tax}
          total={subtotal + tax}
          invoiceNumber="TEST-0001"
          paymentMethod="CASH"
        />
      </div>
    </motion.div>
  );
};

export default PrinterSettings;
