import { supabase } from '@/lib/supabase';
import { readEdgeFunctionResult } from '@/lib/edgeFunctionError';

export const sendWhatsAppBill = async ({ order, items, settings }) => {
  if (!order.customer_phone) {
    throw new Error('No customer phone number on this order.');
  }
  if (!settings.whatsappPhoneNumberId) {
    throw new Error('WhatsApp Phone Number ID is not set in Settings.');
  }

  const { data, error } = await supabase.functions.invoke('send-whatsapp-bill', {
    body: {
      phone: order.customer_phone,
      customerName: order.customer_name,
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
