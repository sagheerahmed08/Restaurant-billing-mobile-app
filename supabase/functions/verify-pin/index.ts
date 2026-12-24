// Supabase Edge Function: verify-pin
//
// Verifies a 4-6 digit shared-device POS PIN using Postgres pgcrypto bcrypt
// and atomic 5-attempt lockout in verify_pos_pin_internal().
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

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: 'Server configuration missing' }, 500);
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

    // Require that the device already holds an active staff session.
    const { data: callerStaff } = await admin
      .from('staff')
      .select('is_active')
      .eq('id', callerAuth.user.id)
      .maybeSingle();

    if (!callerStaff?.is_active) {
      return jsonResponse({ error: 'Active device session required' }, 403);
    }

    const body = await req.json().catch(() => ({}));
    const requestedStaffId = body?.staffId ? String(body.staffId).trim() : '';
    if (requestedStaffId && requestedStaffId !== callerAuth.user.id) {
      return jsonResponse({ ok: false, reason: 'forbidden', error: 'Cannot verify PIN for another staff account.' }, 403);
    }
    const staffId = callerAuth.user.id;
    const pin = String(body?.pin || '').trim();

    if (!/^\d{4,6}$/.test(pin)) {
      return jsonResponse({ ok: false, reason: 'invalid_format' }, 400);
    }

    const { data, error } = await admin.rpc('verify_pos_pin_internal', {
      p_staff_id: staffId,
      p_pin: pin,
    });

    if (error) {
      return jsonResponse({ error: error.message }, 500);
    }

    return jsonResponse(data, data?.ok ? 200 : 401);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error';
    return jsonResponse({ error: message }, 500);
  }
});
