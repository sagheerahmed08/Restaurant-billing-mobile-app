import { useCallback, useRef } from 'react';
import { useReactToPrint } from 'react-to-print';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { usePrinterSettings } from '@/hooks/usePrinterSettings';
import { useToast } from '@/components/ui/use-toast';
import { buildEscPosReceipt } from '@/lib/escpos';
import { printBluetoothBytes } from '@/lib/bluetoothPrinter';
import { getReceiptPageStyle } from '@/lib/receiptCss';

const NativeIosPrint = Capacitor.getPlatform() === 'ios'
  ? registerPlugin('IosPrint')
  : null;

const buildPrintableHtml = (ref, paperSize) => {
  const css = getReceiptPageStyle(paperSize);
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body>${ref.current.outerHTML}</body></html>`;
};

const printNativeHtml = (ref, paperSize, onAfterPrint) => {
  if (!ref?.current) return;

  // Inline self-contained POS stylesheet rather than relying on external <link> URLs,
  // because Android PrintManager's standalone WebView cannot fetch Capacitor virtual assets.
  const html = buildPrintableHtml(ref, paperSize);

  window.AndroidPrintBridge.printHtml(html, window.location.origin + '/', paperSize || '80mm');
  onAfterPrint?.();
};

const printIosHtml = async (ref, paperSize, onAfterPrint, toaster) => {
  if (!ref?.current || !NativeIosPrint) return;
  try {
    const html = buildPrintableHtml(ref, paperSize);
    const res = await NativeIosPrint.printHtml({
      html,
      paperSize: paperSize || '80mm',
      baseUrl: window.location.origin + '/',
    });
    if (!res?.ignored) {
      onAfterPrint?.();
    }
  } catch (err) {
    toaster?.toast?.({
      title: 'Print failed',
      description: err?.message || 'Could not open iOS AirPrint dialog.',
      variant: 'destructive',
    });
  }
};

/**
 * Unified receipt printing hook. Routes to the paired/selected Bluetooth
 * ESC/POS printer when `printer.mode === 'bluetooth'` and `receiptData` is
 * supplied; otherwise falls back to Android PrintManager (with exact 58mm/80mm/A4
 * paper size & self-contained POS CSS) or `react-to-print` on web.
 */
export const useAppPrint = (ref, options = {}) => {
  const { printer } = usePrinterSettings();
  const shopContext = useShopSettings();
  const toastContext = useToast();

  const latestRef = useRef({ ref, options, printer, shopContext, toastContext, printWeb: null });

  const printWeb = useReactToPrint({
    content: () => latestRef.current.ref.current,
    pageStyle: () => getReceiptPageStyle(latestRef.current.printer?.paperSize || '80mm'),
    onAfterPrint: () => latestRef.current.options?.onAfterPrint?.(),
  });

  latestRef.current = { ref, options, printer, shopContext, toastContext, printWeb };

  return useCallback(async () => {
    const {
      ref: targetRef,
      options: opts,
      printer: currentPrinter,
      shopContext: shop,
      toastContext: toaster,
      printWeb: triggerWeb,
    } = latestRef.current;

    const receipt = typeof opts.getReceiptData === 'function'
      ? opts.getReceiptData()
      : opts.receiptData;

    if (currentPrinter?.mode === 'bluetooth' && currentPrinter?.btAddress && receipt) {
      try {
        const bytes = buildEscPosReceipt(receipt, shop?.settings || {}, currentPrinter);
        await printBluetoothBytes(bytes, {
          address: currentPrinter.btAddress,
          name: currentPrinter.btName,
          type: currentPrinter.btType,
        });
        if (!opts.silentSuccess) {
          toaster?.toast?.({
            title: 'Sent to Bluetooth printer',
            description: currentPrinter.btName || currentPrinter.btAddress,
          });
        }
        opts.onAfterPrint?.();
        return;
      } catch (err) {
        const message = err?.message || 'Could not reach the Bluetooth printer.';
        if (opts.onPrintError) {
          opts.onPrintError(err);
        } else {
          toaster?.toast?.({
            title: 'Bluetooth print failed',
            description: message,
            variant: 'destructive',
          });
        }
        return;
      }
    }

    if (Capacitor.isNativePlatform() && window.AndroidPrintBridge) {
      printNativeHtml(targetRef, currentPrinter?.paperSize || '80mm', opts.onAfterPrint);
    } else if (NativeIosPrint) {
      await printIosHtml(targetRef, currentPrinter?.paperSize || '80mm', opts.onAfterPrint, toaster);
    } else {
      triggerWeb();
    }
  }, []);
};
