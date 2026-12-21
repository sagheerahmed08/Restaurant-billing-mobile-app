import { useCallback, useRef } from 'react';
import { useReactToPrint } from 'react-to-print';
import { Capacitor } from '@capacitor/core';
import { useShopSettings } from '@/contexts/ShopSettingsContext';
import { usePrinterSettings } from '@/hooks/usePrinterSettings';
import { useToast } from '@/components/ui/use-toast';
import { buildEscPosReceipt } from '@/lib/escpos';
import { printBluetoothBytes } from '@/lib/bluetoothPrinter';

const printNativeHtml = (ref, onAfterPrint) => {
  if (!ref?.current) return;

  const styleTags = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
    .map((el) => el.outerHTML)
    .join('\n');

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8">${styleTags}</head><body>${ref.current.outerHTML}</body></html>`;

  window.AndroidPrintBridge.printHtml(html, window.location.origin + '/');
  onAfterPrint?.();
};

/**
 * Unified receipt printing hook. Routes to the paired/selected Bluetooth
 * ESC/POS printer when `printer.mode === 'bluetooth'` and `receiptData` is
 * supplied; otherwise falls back to Android PrintManager or `react-to-print`.
 */
export const useAppPrint = (ref, options = {}) => {
  const { printer } = usePrinterSettings();
  const shopContext = useShopSettings();
  const toastContext = useToast();

  const printWeb = useReactToPrint({
    content: () => ref.current,
    onAfterPrint: options.onAfterPrint,
  });

  const latestRef = useRef({ ref, options, printer, shopContext, toastContext, printWeb });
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
      printNativeHtml(targetRef, opts.onAfterPrint);
    } else {
      triggerWeb();
    }
  }, []);
};
