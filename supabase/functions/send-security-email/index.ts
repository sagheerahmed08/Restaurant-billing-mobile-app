// Supabase Edge Function: send-security-email
//
// Sends non-auth transactional security emails (password changed, new-device sign-in)
// via Brevo's transactional SMTP API. Derives the recipient from the caller's
// verified JWT so no caller can trigger an email to someone else's address.
//
// Secrets required:
//   SUPABASE_URL
//   SUPABASE_SERVICE_ROLE_KEY
//   BREVO_API_KEY
//   BREVO_SENDER_EMAIL (e.g. no-reply@mail.digitize.in)
//   BREVO_SENDER_NAME  (default: Digitize)
//   SUPPORT_EMAIL      (default: support@digitize.in)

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

const escapeHtml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

const PASSWORD_CHANGED_TEMPLATE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>Your Digitize password was changed</title>
</head>
<body style="margin:0;padding:0;background-color:#F4F1EC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">The password for {{EMAIL}} was changed on {{TIME}}.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F4F1EC;">
  <tr>
    <td align="center" style="padding:32px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;">
        <tr>
          <td style="background-color:#0C101B;border-radius:16px 16px 0 0;padding:28px 32px;" align="left">
            <span style="display:inline-block;width:36px;height:36px;line-height:36px;text-align:center;border-radius:10px;background-color:#F5A65B;color:#0C101B;font-weight:700;font-size:18px;vertical-align:middle;">D</span>
            <span style="color:#F8F5F0;font-size:18px;font-weight:600;letter-spacing:-0.01em;vertical-align:middle;padding-left:10px;">Digitize</span>
          </td>
        </tr>
        <tr>
          <td style="background-color:#FFFFFF;padding:32px;border-radius:0 0 16px 16px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="width:40px;height:40px;border-radius:20px;background-color:#E7F6EE;text-align:center;line-height:40px;font-size:20px;color:#1E8E5A;">&#10003;</td>
              </tr>
            </table>
            <h1 style="margin:16px 0 12px 0;font-size:22px;line-height:1.3;color:#0C101B;font-weight:600;">Your password was changed</h1>
            <p style="margin:0 0 20px 0;font-size:15px;line-height:1.6;color:#3A3F4B;">The password for your <strong style="color:#0C101B;">{{SHOP_NAME}}</strong> account on Digitize was just changed. For your safety, every other device has been signed out.</p>
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#F7F7F9;border-radius:10px;">
              <tr>
                <td style="padding:14px 16px 4px 16px;font-size:13px;color:#6B7080;width:90px;">Account</td>
                <td style="padding:14px 16px 4px 0;font-size:13px;color:#0C101B;font-weight:600;">{{EMAIL}}</td>
              </tr>
              <tr>
                <td style="padding:4px 16px;font-size:13px;color:#6B7080;">When</td>
                <td style="padding:4px 16px 4px 0;font-size:13px;color:#0C101B;font-weight:600;">{{TIME}}</td>
              </tr>
              <tr>
                <td style="padding:4px 16px 14px 16px;font-size:13px;color:#6B7080;">Device</td>
                <td style="padding:4px 16px 14px 0;font-size:13px;color:#0C101B;font-weight:600;">{{DEVICE}}</td>
              </tr>
            </table>
            <p style="margin:20px 0 0 0;font-size:14px;line-height:1.6;color:#3A3F4B;">If this was you, you don't need to do anything.</p>
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-top:20px;">
              <tr>
                <td style="background-color:#FDECEC;border:1px solid #F5C2C2;border-radius:10px;padding:14px 16px;font-size:13px;line-height:1.6;color:#7A1F1F;">
                  <strong>Wasn't you?</strong> Open the Digitize app, tap <em>Forgot password?</em> to set a new password right away, and tell your restaurant owner. You can also contact us at <a href="mailto:{{SUPPORT_EMAIL}}" style="color:#7A1F1F;font-weight:600;">{{SUPPORT_EMAIL}}</a>.
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td align="center" style="padding:20px 16px 0 16px;font-size:12px;line-height:1.6;color:#8A8F9C;">
            Sent by Digitize, restaurant billing &amp; POS.<br>
            You're getting this because a security setting on your account changed.
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const brevoApiKey = Deno.env.get('BREVO_API_KEY');
    const senderEmail = Deno.env.get('BREVO_SENDER_EMAIL') || 'no-reply@mail.digitize.in';
    const senderName = Deno.env.get('BREVO_SENDER_NAME') || 'Digitize';
    const supportEmail = Deno.env.get('SUPPORT_EMAIL') || 'support@digitize.in';

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: 'Server auth configuration missing' }, 500);
    }
    if (!brevoApiKey) {
      return jsonResponse({ error: 'BREVO_API_KEY secret is not configured' }, 500);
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
    if (callerError || !callerAuth?.user?.email) {
      return jsonResponse({ error: 'Invalid or expired session' }, 401);
    }

    const body = await req.json().catch(() => ({}));
    const event = String(body?.event || 'password_changed');
    if (event !== 'password_changed') {
      return jsonResponse({ error: 'Unsupported security email event' }, 400);
    }

    const { data: shopRow } = await admin
      .from('shop_settings')
      .select('shop_name')
      .limit(1)
      .maybeSingle();

    const userEmail = callerAuth.user.email;
    const nowFormatted = new Date().toUTCString();
    const deviceLabel = String(body?.device || req.headers.get('User-Agent') || 'Unknown device').slice(0, 120);
    const shopName = String(shopRow?.shop_name || 'Digitize');

    const htmlContent = PASSWORD_CHANGED_TEMPLATE
      .replaceAll('{{EMAIL}}', escapeHtml(userEmail))
      .replaceAll('{{TIME}}', escapeHtml(nowFormatted))
      .replaceAll('{{DEVICE}}', escapeHtml(deviceLabel))
      .replaceAll('{{SHOP_NAME}}', escapeHtml(shopName))
      .replaceAll('{{SUPPORT_EMAIL}}', escapeHtml(supportEmail));

    const brevoRes = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': brevoApiKey,
        'Content-Type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: userEmail }],
        replyTo: { email: supportEmail, name: `${senderName} Support` },
        subject: 'Your Digitize password was changed',
        htmlContent,
        headers: {
          'X-Mailin-Track': '0',
          'X-Mailin-Track-Links': '0',
          'X-Mailin-Track-Opens': '0',
        },
      }),
    });

    if (!brevoRes.ok) {
      const detail = await brevoRes.text();
      return jsonResponse({ error: 'Brevo delivery failed', detail }, 502);
    }

    await admin.from('audit_log').insert({
      event_type: 'auth.password_changed',
      actor_id: callerAuth.user.id,
      actor_email: userEmail,
      target_id: callerAuth.user.id,
      target_email: userEmail,
      metadata: { device: deviceLabel },
    });

    return jsonResponse({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error';
    return jsonResponse({ error: message }, 500);
  }
});
