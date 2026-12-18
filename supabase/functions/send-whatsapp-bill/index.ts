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
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.0';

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
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: 'Server auth configuration missing' }, 500);
    }

    const authHeader = req.headers.get('Authorization') || '';
    const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!jwt) {
      return jsonResponse({ error: 'Missing Authorization token' }, 401);
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: callerAuth, error: callerError } = await admin.auth.getUser(jwt);
    if (callerError || !callerAuth?.user) {
      return jsonResponse({ error: 'Invalid or expired session' }, 401);
    }

    const { data: callerStaff, error: staffCheckError } = await admin
      .from('staff')
      .select('is_active, role')
      .eq('id', callerAuth.user.id)
      .maybeSingle();

    if (staffCheckError || !callerStaff?.is_active || !callerStaff?.role) {
      return jsonResponse({ error: 'Active staff account required' }, 403);
    }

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

    const cleanPhoneNumberId = String(phoneNumberId).trim();
    if (!/^\d+$/.test(cleanPhoneNumberId)) {
      return jsonResponse({ error: 'Invalid WhatsApp Phone Number ID' }, 400);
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

    const waRes = await fetch(`https://graph.facebook.com/v20.0/${cleanPhoneNumberId}/messages`, {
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
