// Supabase Edge Function: admin-create-staff
//
// Creates a staff user on behalf of an active owner without exposing the
// service-role key to the browser/app bundle.
//
// Secrets required:
//   SUPABASE_URL
//   SUPABASE_SERVICE_ROLE_KEY
//   SUPABASE_ANON_KEY (automatically provided by Supabase runtime)

import { serve } from 'https://deno.land/std@0.203.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.0';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const VALID_ROLES = new Set(['owner', 'manager', 'cashier', 'server']);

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
      .select('id, email, role, is_active')
      .eq('id', callerAuth.user.id)
      .maybeSingle();

    if (staffCheckError || !callerStaff?.is_active || callerStaff.role !== 'owner') {
      return jsonResponse({ error: 'Only an active owner can create staff accounts' }, 403);
    }

    const body = await req.json();
    const email = String(body?.email || '').trim().toLowerCase();
    const password = String(body?.password || '');
    const fullName = String(body?.full_name || '').trim();
    const role = String(body?.role || 'cashier').trim();

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonResponse({ error: 'Enter a valid email address' }, 400);
    }
    if (password.length < 8) {
      return jsonResponse({ error: 'Password must be at least 8 characters' }, 400);
    }
    if (!VALID_ROLES.has(role)) {
      return jsonResponse({ error: 'Invalid staff role' }, 400);
    }

    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName || undefined,
        must_change_password: true,
      },
    });

    if (createError || !created?.user) {
      const msg = createError?.message || 'Could not create auth user';
      const status = /already/i.test(msg) ? 409 : 400;
      return jsonResponse({ error: msg }, status);
    }

    const { error: upsertError } = await admin
      .from('staff')
      .upsert(
        {
          id: created.user.id,
          email,
          full_name: fullName || null,
          role,
          is_active: true,
          must_change_password: true,
        },
        { onConflict: 'id' },
      );

    if (upsertError) {
      return jsonResponse({ error: upsertError.message }, 500);
    }

    await admin.from('audit_log').insert({
      event_type: 'staff.created',
      actor_id: callerStaff.id,
      actor_email: callerStaff.email,
      target_id: created.user.id,
      target_email: email,
      metadata: { role },
    });

    return jsonResponse({
      user: {
        id: created.user.id,
        email,
        full_name: fullName || null,
        role,
        is_active: true,
        must_change_password: true,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error';
    return jsonResponse({ error: message }, 500);
  }
});
