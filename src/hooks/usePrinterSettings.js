import { useCallback, useEffect, useState } from 'react';

const KEY = 'digibill.printerSettings';

/**
 * Printer configuration is deliberately per-device, not stored in shop_settings:
 * the counter may run an 80mm thermal roll while the office prints A4, and both
 * are the same restaurant. Keeping it in localStorage means each terminal is
 * configured independently and no migration is needed.
 *
 * Printer *selection* is not here on purpose — that belongs to the OS print
 * dialog (Android PrintManager or the browser), which the app hands off to.
 */
export const PAPER_SIZES = [
  { value: '58mm', label: '58 mm', hint: 'Narrow thermal roll' },
  { value: '80mm', label: '80 mm', hint: 'Standard thermal roll' },
  { value: 'a4', label: 'A4', hint: 'Office / laser printer' },
];

export const FONT_SCALES = [
  { value: 'small', label: 'Small' },
  { value: 'normal', label: 'Normal' },
  { value: 'large', label: 'Large' },
];

const DEFAULTS = {
  paperSize: '80mm',
  fontScale: 'normal',
  copies: 1,
  autoPrint: false,
  mode: 'system', // 'system' | 'bluetooth'
  btAddress: '',
  btName: '',
  btType: 'classic',
};

// Same-document broadcast. Every usePrinterSettings() call has its own state,
// so without this the settings page would update its own copy while the Invoice
// rendering the receipt kept the old one - the settings would appear to save
// and then be ignored at print time. The storage event only fires in *other*
// tabs, so it cannot cover this.
const CHANNEL = 'digibill:printer-settings';

const read = () => {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : { ...DEFAULTS };
  } catch {
    return { ...DEFAULTS };
  }
};

export const usePrinterSettings = () => {
  const [printer, setPrinter] = useState(read);

  useEffect(() => {
    // storage: other tabs on this device. CHANNEL: other hook instances in this
    // document, which is what keeps the receipt in step with the settings page.
    const onStorage = (event) => { if (event.key === KEY) setPrinter(read()); };
    const onLocal = (event) => setPrinter(event.detail);
    window.addEventListener('storage', onStorage);
    window.addEventListener(CHANNEL, onLocal);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(CHANNEL, onLocal);
    };
  }, []);

  const broadcast = (next) => {
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* blocked storage */ }
    // Dispatch on a microtask so listener hooks in sibling components (e.g. off-screen Invoice)
    // never update synchronously inside another component's setState updater.
    queueMicrotask(() => {
      window.dispatchEvent(new CustomEvent(CHANNEL, { detail: next }));
    });
  };

  const update = useCallback((patch) => {
    setPrinter((current) => {
      const next = { ...current, ...patch };
      broadcast(next);
      return next;
    });
  }, []);

  const reset = useCallback(() => {
    const next = { ...DEFAULTS };
    try { localStorage.removeItem(KEY); } catch { /* blocked storage */ }
    queueMicrotask(() => {
      window.dispatchEvent(new CustomEvent(CHANNEL, { detail: next }));
    });
    setPrinter(next);
  }, []);

  return { printer, update, reset };
};

// Width and type size the Invoice renders at for a given paper choice.
export const paperClasses = (paperSize, fontScale) => {
  const width = {
    '58mm': 'w-[58mm]',
    '80mm': 'w-[80mm]',
    a4: 'w-[210mm] max-w-full',
  }[paperSize] || 'w-[80mm]';

  const font = {
    small: 'text-[10px]',
    normal: 'text-xs',
    large: 'text-sm',
  }[fontScale] || 'text-xs';

  return { width, font };
};
