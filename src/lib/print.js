import { useReactToPrint } from 'react-to-print';
import { Capacitor } from '@capacitor/core';

const printNative = (ref, onAfterPrint) => {
  if (!ref.current) return;

  const styleTags = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
    .map((el) => el.outerHTML)
    .join('\n');

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8">${styleTags}</head><body>${ref.current.outerHTML}</body></html>`;

  window.AndroidPrintBridge.printHtml(html, window.location.origin + '/');
  onAfterPrint?.();
};

export const useAppPrint = (ref, options = {}) => {
  const printWeb = useReactToPrint({
    content: () => ref.current,
    ...options,
  });

  return () => {
    if (Capacitor.isNativePlatform() && window.AndroidPrintBridge) {
      printNative(ref, options.onAfterPrint);
    } else {
      printWeb();
    }
  };
};
