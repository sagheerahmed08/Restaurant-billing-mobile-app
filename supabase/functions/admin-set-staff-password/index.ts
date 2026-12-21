// Supabase Edge Function: admin-set-staff-password
//
// Lets the signed-in owner set a new password for a staff member directly from
// Settings -> Users & Staff, with no emailed code. The service-role key stays
// on the server. Owners can't use this on themselves (they change their own
// password in place) or on another owner account.
//
// Records an audit_log entry.
//
// Secrets required:
//   SUPABASE_URL
//   SUPABASE_SERVICE_ROLE_KEY

import { serve } from 'https://deno.land/std@0.203.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.0';

const MIN_PASSWORD = 8;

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

    const callerId = callerAuth.user.id;
    const { data: callerStaff, error: staffError } = await admin
      .from('staff')
      .select('id, email, role, is_active')
      .eq('id', callerId)
      .maybeSingle();

    if (staffError || !callerStaff?.is_active || callerStaff.role !== 'owner') {
      return jsonResponse({ error: 'Only an active owner can set staff passwords' }, 403);
    }

    const body = await req.json().catch(() => ({}));
    const staffId = String(body?.staff_id || '').trim();
    const password = String(body?.password || '');

    if (!staffId) {
      return jsonResponse({ error: 'Choose a staff member' }, 400);
    }
    if (password.trim().length < MIN_PASSWORD) {
      return jsonResponse({ error: `Password must be at least ${MIN_PASSWORD} non-space characters` }, 400);
    }
    if (staffId === callerId) {
      return jsonResponse({ error: 'Change your own password from "Your password" instead' }, 400);
    }

    const { data: target, error: targetError } = await admin
      .from('staff')
      .select('id, email, role')
      .eq('id', staffId)
      .maybeSingle();
    if (targetError) {
      return jsonResponse({ error: targetError.message }, 500);
    }
    if (!target) {
      return jsonResponse({ error: 'Staff member not found' }, 404);
    }
    if (target.role === 'owner') {
      return jsonResponse({ error: 'Another owner must change their own password' }, 403);
    }

    const { error: updateError } = await admin.auth.admin.updateUserById(staffId, { password });
    if (updateError) {
      return jsonResponse({ error: updateError.message || 'Could not set the password' }, 400);
    }

    await admin.from('audit_log').insert({
      event_type: 'staff.password_set_by_owner',
      actor_id: callerId,
      actor_email: callerStaff.email,
      target_id: staffId,
      target_email: target.email,
      metadata: { role: target.role },
    });

    return jsonResponse({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error';
    return jsonResponse({ error: message }, 500);
  }
});
