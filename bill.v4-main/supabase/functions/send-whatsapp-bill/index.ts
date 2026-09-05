// Supabase Edge Function: send-whatsapp-bill
//
// Sends a settled order's bill to the customer via the WhatsApp Cloud API.
// The access token lives in this function's environment only (set it as a
// secret in the Supabase Dashboard -> Edge Functions -> Secrets, or via
// `supabase secrets set WHATSAPP_ACCESS_TOKEN=...`) -- it must never be
// shipped inside the app itself.
//
// Deploy: paste this file's contents into Supabase Dashboard -> Edge
// Functions -> Create a new function named "send-whatsapp-bill", or deploy
// with the Supabase CLI: `supabase functions deploy send-whatsapp-bill`.

import { serve } from 'https://deno.land/std@0.203.0/http/server.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const {
      phone,
      customerName,
      invoiceNumber,
      tableName,
      items,
      subtotal,
      discount,
      tax,
      total,
      paymentMethod,
      shopName,
      phoneNumberId,
      templateName,
    } = await req.json();

    if (!phone || !phoneNumberId) {
      return jsonResponse({ error: 'Missing phone or phoneNumberId' }, 400);
    }

    const accessToken = Deno.env.get('WHATSAPP_ACCESS_TOKEN');
    if (!accessToken) {
      return jsonResponse({ error: 'WHATSAPP_ACCESS_TOKEN secret is not configured on this function' }, 500);
    }

    const fmt = (n: number) => Number(n || 0).toFixed(2);
    const lines = (items || [])
      .map((i: { qty: number; name: string; variant?: string; price: number }) =>
        `${i.qty}x ${i.name}${i.variant ? ` (${i.variant})` : ''} - ${fmt(i.price)}`
      )
      .join('\n');

    const billText = [
      `*${shopName || 'Your Bill'}*`,
      `Table: ${tableName || '-'}`,
      `Invoice: ${invoiceNumber}`,
      '',
      lines,
      '',
      `Subtotal: ${fmt(subtotal)}`,
      discount ? `Discount: -${fmt(discount)}` : null,
      `Tax: ${fmt(tax)}`,
      `*Total: ${fmt(total)}*`,
      `Payment: ${paymentMethod}`,
      '',
      `Thank you, ${customerName || 'valued customer'}!`,
    ].filter(Boolean).join('\n');

    const normalizedPhone = String(phone).replace(/[^\d]/g, '');

    const waRes = await fetch(`https://graph.facebook.com/v20.0/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: normalizedPhone,
        type: 'template',
        template: {
          name: templateName || 'bill_notification',
          language: { code: 'en' },
          components: [
            {
              type: 'body',
              parameters: [{ type: 'text', text: billText }],
            },
          ],
        },
      }),
    });

    const waData = await waRes.json();

    if (!waRes.ok) {
      return jsonResponse({ error: waData }, 502);
    }

    return jsonResponse({ success: true, data: waData });
  } catch (error) {
    return jsonResponse({ error: (error as Error).message }, 500);
  }
});
