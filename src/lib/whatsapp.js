import { supabase } from '@/lib/supabase';
import { readEdgeFunctionResult } from '@/lib/edgeFunctionError';
import { buildInvoicePngDataUrl, buildInvoicePngFile } from '@/lib/receiptImage';

export const normalizeWhatsAppDigits = (phone) => {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.length === 10 ? `91${digits}` : digits;
};

export const buildWhatsAppImageCaption = ({ order = {}, settings = {} }) => {
  const sym = settings.currency?.symbol || '₹';
  const shopName = settings.shopName || 'digidine';
  const billNo = order.invoice_number ? ` · ${order.invoice_number}` : '';
  const total = `${sym}${Number(order.total_amount || 0).toFixed(2)}`;
  return `*${shopName}*${billNo} — Total ${total}`;
};

export const buildWhatsAppReceiptText = ({ order, items = [], settings = {} }) => {
  const sym = settings.currency?.symbol || '₹';
  const shopName = settings.shopName || 'digidine';
  const guest = order.customer?.name || order.customer_name || 'Walk-in customer';
  const isTakeaway = (order.order_type || (order.table_name ? 'dine_in' : 'takeaway')) === 'takeaway';
  const orderLabel = order.table_name || (isTakeaway ? 'Take Away' : 'Dine In');
  const lines = [
    `*${shopName}*`,
    `Bill No: ${order.invoice_number || '-'}`,
    `Date: ${new Date(order.closed_at || order.created_at || Date.now()).toLocaleString()}`,
    `Order: ${orderLabel}`,
    `Guest: ${guest}`,
    '',
  ];

  if (items.length > 0) {
    lines.push('Items:');
    items.forEach((item) => {
      const label = item.variant_name ? `${item.item_name} (${item.variant_name})` : item.item_name;
      lines.push(`• ${label} × ${item.quantity} — ${sym}${Number(item.total_price || 0).toFixed(2)}`);
    });
    lines.push('');
  }

  lines.push(`Subtotal: ${sym}${Number(order.subtotal ?? order.total_amount ?? 0).toFixed(2)}`);
  if (Number(order.discount_amount) > 0) {
    lines.push(`Discount: -${sym}${Number(order.discount_amount).toFixed(2)}`);
  }
  lines.push(`Tax: ${sym}${Number(order.tax_amount || 0).toFixed(2)}`);
  lines.push(`*Grand Total: ${sym}${Number(order.total_amount || 0).toFixed(2)}*`);
  if (order.payment_method) {
    lines.push(`Payment: ${order.payment_method}`);
  }
  lines.push('', '_Powered by Digitize_');
  return lines.join('\n');
};

export const sendWhatsAppBill = async ({ order, items, settings }) => {
  const phone = order.customer?.phone || order.customer_phone;
  if (!phone) {
    throw new Error('No customer phone number on this order.');
  }
  if (!settings.whatsappPhoneNumberId) {
    throw new Error('WhatsApp Phone Number ID is not set in Settings.');
  }

  const { data, error } = await supabase.functions.invoke('send-whatsapp-bill', {
    body: {
      phone,
      customerName: order.customer?.name || order.customer_name,
      invoiceNumber: order.invoice_number,
      tableName: order.table_name,
      items: items.map((i) => ({
        name: i.item_name,
        variant: i.variant_name,
        qty: i.quantity,
        price: i.total_price,
      })),
      subtotal: order.subtotal,
      discount: order.discount_amount,
      tax: order.tax_amount,
      total: order.total_amount,
      paymentMethod: order.payment_method,
      shopName: settings.shopName,
      phoneNumberId: settings.whatsappPhoneNumberId,
      templateName: settings.whatsappTemplateName || 'bill_notification',
    },
  });

  const { payload, errorMessage } = await readEdgeFunctionResult(data, error);
  if (error || payload?.error) {
    throw new Error(errorMessage || 'Failed to send WhatsApp bill.');
  }
  return payload ?? data;
};

export const shareWhatsAppBill = async ({ order, items = [], settings = {} }) => {
  const phone = order.customer?.phone || order.customer_phone;
  if (phone && settings.whatsappPhoneNumberId) {
    await sendWhatsAppBill({ order, items, settings });
    return { mode: 'cloud' };
  }

  const text = buildWhatsAppReceiptText({ order, items, settings });
  const caption = buildWhatsAppImageCaption({ order, settings });
  const digits = normalizeWhatsAppDigits(phone);
  const title = order.invoice_number || 'Invoice';
  const pngDataUrl = buildInvoicePngDataUrl({ order, items, settings });

  if (
    pngDataUrl
    && typeof window !== 'undefined'
    && window.AndroidShareBridge
    && typeof window.AndroidShareBridge.shareImageToWhatsApp === 'function'
  ) {
    window.AndroidShareBridge.shareImageToWhatsApp(pngDataUrl, digits, caption, title);
    return { mode: 'android-image', digits };
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    const file = await buildInvoicePngFile({ order, items, settings });
    if (file && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title, text: caption });
      return { mode: 'native-share-image' };
    }
  }

  if (pngDataUrl && typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const link = document.createElement('a');
    link.href = pngDataUrl;
    link.download = `${String(title).replace(/[^a-zA-Z0-9_-]/g, '_')}.png`;
    document.body?.appendChild?.(link);
    link.click?.();
    link.remove?.();
  }

  const waUrl = digits
    ? `https://wa.me/${digits}?text=${encodeURIComponent(pngDataUrl ? caption : text)}`
    : `https://wa.me/?text=${encodeURIComponent(pngDataUrl ? caption : text)}`;

  if (
    typeof window !== 'undefined'
    && window.AndroidShareBridge
    && typeof window.AndroidShareBridge.openWhatsAppOrShare === 'function'
  ) {
    const nativeUrl = digits
      ? `whatsapp://send?phone=${digits}&text=${encodeURIComponent(text)}`
      : `whatsapp://send?text=${encodeURIComponent(text)}`;
    window.AndroidShareBridge.openWhatsAppOrShare(nativeUrl, text, title);
    return { mode: 'android-bridge', url: nativeUrl };
  }

  if (typeof window !== 'undefined') {
    const popup = window.open(waUrl, '_blank', 'noopener,noreferrer');
    if (popup) return { mode: pngDataUrl ? 'whatsapp-image-download' : 'whatsapp', url: waUrl };
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    await navigator.share({ title, text });
    return { mode: 'native-share', url: waUrl };
  }

  if (typeof window !== 'undefined') {
    window.location.href = waUrl;
  }
  return { mode: pngDataUrl ? 'whatsapp-image-download' : 'whatsapp', url: waUrl };
};
