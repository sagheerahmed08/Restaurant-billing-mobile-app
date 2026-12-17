// Supabase Edge Function: admin-update-owner
//
// Lets the signed-in owner change their primary owner email directly from
// Settings -> Users & Staff without exposing the service-role key or needing SQL.
// Updates auth.users (confirmed immediately), staff.email, shop_settings.owner_email,
// and records an audit_log entry.
//
// Secrets required:
//   SUPABASE_URL
//   SUPABASE_SERVICE_ROLE_KEY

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

const decodeJwtPayload = (jwt: string): Record<string, unknown> => {
  try {
    const [, payload] = jwt.split('.');
    if (!payload) return {};
    const normalized = payload.replaceAll('-', '+').replaceAll('_', '/');
    const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
    return JSON.parse(atob(padded));
  } catch {
    return {};
  }
};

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

    const callerId = callerAuth.user.id;
    const { data: callerStaff, error: staffError } = await admin
      .from('staff')
      .select('id, email, role, is_active')
      .eq('id', callerId)
      .maybeSingle();

    if (staffError || !callerStaff?.is_active || callerStaff.role !== 'owner') {
      return jsonResponse({ error: 'Only an active owner can change the primary owner email' }, 403);
    }

    // Enforce AAL2 if the owner already has verified MFA enrolled.
    const { data: factorsData } = await admin.auth.admin.mfa.listFactors({ userId: callerId });
    const hasVerifiedMfa = (factorsData?.factors || []).some((f) => f.status === 'verified');
    const claims = decodeJwtPayload(jwt);
    if (hasVerifiedMfa && claims.aal !== 'aal2') {
      return jsonResponse({ error: 'Verify two-factor authentication (AAL2) before changing the owner email' }, 403);
    }

    const body = await req.json().catch(() => ({}));
    const nextEmail = String(body?.email || '').trim().toLowerCase();
    if (!nextEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
      return jsonResponse({ error: 'Enter a valid email address' }, 400);
    }

    if (nextEmail === (callerStaff.email || '').toLowerCase()) {
      return jsonResponse({ error: 'That is already your current owner email' }, 400);
    }

    const { error: authUpdateError } = await admin.auth.admin.updateUserById(callerId, {
      email: nextEmail,
      email_confirm: true,
    });
    if (authUpdateError) {
      const msg = authUpdateError.message || 'Could not update auth email';
      const status = /already|exists/i.test(msg) ? 409 : 400;
      return jsonResponse({ error: msg }, status);
    }

    const { error: staffUpdateError } = await admin
      .from('staff')
      .update({ email: nextEmail })
      .eq('id', callerId);
    if (staffUpdateError) {
      return jsonResponse({ error: staffUpdateError.message }, 500);
    }

    const { data: shopRow } = await admin.from('shop_settings').select('id').limit(1).maybeSingle();
    if (shopRow?.id) {
      await admin.from('shop_settings').update({ owner_email: nextEmail }).eq('id', shopRow.id);
    }

    await admin.from('audit_log').insert({
      event_type: 'owner.email_changed',
      actor_id: callerId,
      actor_email: callerStaff.email,
      target_id: callerId,
      target_email: nextEmail,
      metadata: { previous_email: callerStaff.email, new_email: nextEmail },
    });

    return jsonResponse({ ok: true, email: nextEmail });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error';
    return jsonResponse({ error: message }, 500);
  }
});
