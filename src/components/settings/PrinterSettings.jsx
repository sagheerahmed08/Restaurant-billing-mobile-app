import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Printer, Ruler, Type, Copy, Zap, RotateCcw, Info,
  Bluetooth, BluetoothConnected, Search, Check, Unlink, LoaderCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { SwitchIndicator } from '@/components/ui/switch';
import { useToast } from '@/components/ui/use-toast';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { usePrinterSettings, PAPER_SIZES, FONT_SCALES } from '@/hooks/usePrinterSettings';
import { useAppPrint } from '@/lib/print';
import {
  connectBluetoothPrinter,
  disconnectBluetoothPrinter,
  getBluetoothStatus,
  isBluetoothPrintingSupported,
  scanBluetoothPrinters,
} from '@/lib/bluetoothPrinter';
import { tapLight } from '@/lib/haptics';
import BackButton from '@/components/shared/BackButton';
import Invoice from '@/components/Invoice';

// A fixed sample so the test print exercises the layout - a long name to check
// wrapping, a variant, and multiple lines - without touching real orders.
const SAMPLE_ITEMS = [
  { id: 's1', item_name: 'Chicken Biryani', variant_name: 'Full', unit_price: 240, quantity: 2, total_price: 480 },
  { id: 's2', item_name: 'Masala Dosa', variant_name: null, unit_price: 80, quantity: 1, total_price: 80 },
  { id: 's3', item_name: 'Fresh Lime Soda Sweet And Salted', variant_name: null, unit_price: 60, quantity: 3, total_price: 180 },
];

const PRINT_MODES = [
  { value: 'system', label: 'System Print', hint: 'OS print dialog / PDF' },
  { value: 'bluetooth', label: 'Bluetooth Thermal', hint: 'Direct 58/80mm ESC/POS' },
];

const PrinterSettings = () => {
  const { toast } = useToast();
  const { settings } = useShopSettings();
  const { printer, update, reset } = usePrinterSettings();
  const testRef = useRef();

  const [scanning, setScanning] = useState(false);
  const [connectingAddr, setConnectingAddr] = useState('');
  const [devices, setDevices] = useState([]);
  const [scanError, setScanError] = useState('');
  const [btStatus, setBtStatus] = useState(null);

  const subtotal = SAMPLE_ITEMS.reduce((sum, i) => sum + i.total_price, 0);
  const tax = subtotal * (settings.taxRate || 0);

  const sampleReceipt = useMemo(() => ({
    items: SAMPLE_ITEMS,
    customerInfo: { name: 'Test Customer', phone: '9000000000' },
    tableName: null,
    orderType: 'dine_in',
    subtotal,
    discount: 0,
    tax,
    total: subtotal + tax,
    invoiceNumber: 'TEST-0001',
    paymentMethod: 'CASH',
    date: new Date().toISOString(),
  }), [subtotal, tax]);

  const printTest = useAppPrint(testRef, { receiptData: sampleReceipt });

  useEffect(() => {
    let active = true;
    getBluetoothStatus()
      .then((status) => { if (active) setBtStatus(status); })
      .catch(() => {});
    return () => { active = false; };
  }, [printer.mode, printer.btAddress]);

  const runTestPrint = async () => {
    if (printer.mode === 'bluetooth' && !printer.btAddress) {
      toast({
        title: 'No Bluetooth printer selected',
        description: 'Tap Detect Printers to choose a paired Bluetooth thermal printer first.',
        variant: 'destructive',
      });
      return;
    }
    await printTest();
    if (printer.mode !== 'bluetooth') {
      toast({ title: 'Test receipt sent', description: 'Check alignment and margins on the paper.' });
    }
  };

  const handleScan = async () => {
    setScanError('');
    setScanning(true);
    try {
      const found = await scanBluetoothPrinters();
      setDevices(found);
      if (found.length === 0) {
        setScanError('No Bluetooth devices found. Turn on your printer and pair it in Android Bluetooth settings if needed.');
      }
      // Single Web BLE picker choice auto-connects and selects immediately.
      if (found.length === 1 && !window.AndroidPrintBridge && navigator.bluetooth) {
        const picked = found[0];
        update({
          mode: 'bluetooth',
          btAddress: picked.address,
          btName: picked.name,
          btType: picked.type || 'ble',
        });
        toast({ title: 'Printer connected', description: picked.name });
      }
    } catch (err) {
      const message = err?.message || 'Failed to scan Bluetooth printers.';
      setScanError(message);
      toast({ title: 'Bluetooth scan failed', description: message, variant: 'destructive' });
    } finally {
      setScanning(false);
    }
  };

  const handleSelectDevice = async (device) => {
    setScanError('');
    setConnectingAddr(device.address);
    try {
      const res = await connectBluetoothPrinter(device.address);
      update({
        mode: 'bluetooth',
        btAddress: device.address,
        btName: res?.name || device.name,
        btType: device.type || 'classic',
        paperSize: printer.paperSize === 'a4' ? '80mm' : printer.paperSize,
      });
      setBtStatus((prev) => ({
        ...(prev || {}),
        connectedAddress: device.address,
        connectedName: res?.name || device.name,
      }));
      toast({ title: 'Printer selected', description: `${res?.name || device.name} is ready for bills.` });
    } catch (err) {
      const message = err?.message || 'Could not connect to this printer.';
      setScanError(message);
      toast({ title: 'Connection failed', description: message, variant: 'destructive' });
    } finally {
      setConnectingAddr('');
    }
  };

  const handleTestConnection = async () => {
    if (!printer.btAddress) return;
    setConnectingAddr(printer.btAddress);
    try {
      const res = await connectBluetoothPrinter(printer.btAddress);
      setBtStatus((prev) => ({
        ...(prev || {}),
        connectedAddress: printer.btAddress,
        connectedName: res?.name || printer.btName,
      }));
      toast({ title: 'Printer reachable', description: res?.name || printer.btName });
    } catch (err) {
      toast({
        title: 'Printer offline',
        description: err?.message || 'Make sure the printer is powered on and in range.',
        variant: 'destructive',
      });
    } finally {
      setConnectingAddr('');
    }
  };

  const handleForgetPrinter = async () => {
    await disconnectBluetoothPrinter().catch(() => {});
    update({ btAddress: '', btName: '', btType: 'classic' });
    setBtStatus((prev) => (prev ? { ...prev, connectedAddress: null, connectedName: null } : prev));
    toast({ title: 'Bluetooth printer cleared' });
  };

  const Option = ({ active, onClick, label, hint }) => (
    <button
      type="button"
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

  const btSupported = isBluetoothPrintingSupported();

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
          <Bluetooth className="w-4 h-4 text-primary" />
          <Label className="text-sm font-bold">Print Method</Label>
        </div>
        <div className="flex gap-2">
          {PRINT_MODES.map((m) => (
            <Option
              key={m.value}
              active={(printer.mode || 'system') === m.value}
              onClick={() => update({ mode: m.value })}
              label={m.label}
              hint={m.hint}
            />
          ))}
        </div>

        {printer.mode === 'bluetooth' && (
          <div className="pt-2 border-t border-border/70 space-y-3">
            {printer.btAddress ? (
              <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0">
                      <BluetoothConnected className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{printer.btName || 'Bluetooth Printer'}</p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {printer.btAddress} · {printer.btType === 'ble' ? 'BLE' : 'Classic SPP'}
                        {btStatus?.connectedAddress === printer.btAddress ? ' · Connected' : ''}
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleForgetPrinter}
                    className="h-8 px-2 text-xs text-destructive hover:text-destructive hover:bg-destructive/10 shrink-0"
                    aria-label="Forget saved Bluetooth printer"
                  >
                    <Unlink className="w-3.5 h-3.5 mr-1" /> Forget
                  </Button>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleTestConnection}
                  disabled={connectingAddr === printer.btAddress}
                  className="w-full h-9 rounded-lg text-xs"
                >
                  {connectingAddr === printer.btAddress ? (
                    <>
                      <LoaderCircle className="w-3.5 h-3.5 mr-1.5 animate-spin" /> Checking printer…
                    </>
                  ) : (
                    'Test Connection'
                  )}
                </Button>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Pair your 58 mm or 80 mm Bluetooth printer (Classic SPP / BLE on Android, or BLE on iPhone/iPad), then tap Detect Printers.
              </p>
            )}

            <Button
              type="button"
              variant="outline"
              className="w-full h-11 rounded-xl"
              onClick={handleScan}
              disabled={scanning || !btSupported}
            >
              {scanning ? (
                <>
                  <LoaderCircle className="w-4 h-4 mr-2 animate-spin" /> Scanning for Bluetooth printers…
                </>
              ) : (
                <>
                  <Search className="w-4 h-4 mr-2" /> Detect Printers
                </>
              )}
            </Button>

            {!btSupported && (
              <p className="text-xs text-amber-600 dark:text-amber-400">
                Direct Bluetooth scanning requires the digidine mobile app (or Chrome/Edge with a BLE thermal printer). Safari iOS users can use System Print above for AirPrint.
              </p>
            )}

            {scanError && (
              <p className="text-xs text-destructive">{scanError}</p>
            )}

            {devices.length > 0 && (
              <div className="space-y-1.5" role="list" aria-label="Detected Bluetooth devices">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Detected Devices ({devices.length})
                </p>
                {devices.map((dev) => {
                  const selected = printer.btAddress === dev.address;
                  const connecting = connectingAddr === dev.address;
                  return (
                    <button
                      key={dev.address}
                      type="button"
                      disabled={Boolean(connectingAddr)}
                      onClick={() => handleSelectDevice(dev)}
                      className={`w-full rounded-xl border px-3 py-2.5 text-left flex items-center justify-between gap-2 transition-colors min-h-[44px] ${
                        selected ? 'border-primary bg-primary/10' : 'border-border hover:bg-accent/50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="text-sm font-semibold truncate">{dev.name}</p>
                          {dev.isLikelyPrinter && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary/10 text-primary font-medium shrink-0">
                              Printer
                            </span>
                          )}
                          {dev.bonded && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground font-medium shrink-0">
                              Paired
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-muted-foreground truncate">{dev.address}</p>
                      </div>
                      <span className="shrink-0 text-primary">
                        {connecting ? (
                          <LoaderCircle className="w-4 h-4 animate-spin" />
                        ) : selected ? (
                          <Check className="w-4 h-4" />
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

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
        {printer.mode === 'bluetooth' && printer.paperSize === 'a4' && (
          <p className="text-xs text-muted-foreground">
            Bluetooth thermal rolls use 58 mm or 80 mm; ESC/POS formatting uses 80 mm layout when A4 is selected.
          </p>
        )}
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
          onClick={() => { tapLight(); update({ autoPrint: !printer.autoPrint }); }}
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
          <SwitchIndicator checked={!!printer.autoPrint} />
        </motion.button>
      </section>

      <div className="space-y-2">
        <Button className="w-full h-12 rounded-xl" onClick={runTestPrint}>
          <Printer className="w-4 h-4 mr-2" /> Print Test Receipt
        </Button>
        <Button
          variant="outline"
          className="w-full h-11 rounded-xl"
          onClick={() => {
            disconnectBluetoothPrinter().catch(() => {});
            reset();
            toast({ title: 'Printer settings reset' });
          }}
        >
          <RotateCcw className="w-4 h-4 mr-2" /> Reset to defaults
        </Button>
      </div>

      <p className="text-xs text-muted-foreground flex items-start gap-2 px-1">
        <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
        <span>
          {printer.mode === 'bluetooth'
            ? (printer.btAddress
              ? `Bills print directly via Bluetooth ESC/POS to ${printer.btName || printer.btAddress}.`
              : 'Select Bluetooth Thermal above and tap Detect Printers to bind a paired printer.')
            : "Which printer is used is chosen in your device's print dialog, not here. These settings control what the app sends to it."}
        </span>
      </p>

      {/* The sample receipt lives off screen purely to hold the print ref. */}
      <div style={{ display: 'none' }} aria-hidden="true">
        <Invoice
          ref={testRef}
          items={SAMPLE_ITEMS}
          customerInfo={{ name: 'Test Customer', phone: '9000000000' }}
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
