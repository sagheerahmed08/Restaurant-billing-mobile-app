import { supabase } from '@/lib/supabase';

const AUDIT_BATCH = 500;

/**
 * Fetches matching `audit_log` rows across pages (up to `maxRows`) so CSV/Excel
 * audit exports never stop at page 1.
 */
export const fetchAllAuditLogs = async ({
  category = 'all',
  startIso = null,
  endIso = null,
  maxRows = 2000,
} = {}) => {
  const all = [];
  for (let offset = 0; offset < maxRows; offset += AUDIT_BATCH) {
    let query = supabase
      .from('audit_log')
      .select('id, event_type, actor_email, target_email, metadata, created_at')
      .order('created_at', { ascending: false })
      .range(offset, offset + AUDIT_BATCH - 1);

    if (category && category !== 'all') {
      query = query.like('event_type', `${category}%`);
    }
    if (startIso) query = query.gte('created_at', startIso);
    if (endIso) query = query.lte('created_at', endIso);

    const { data, error } = await query;
    if (error) throw error;
    const chunk = data || [];
    all.push(...chunk);
    if (chunk.length < AUDIT_BATCH) break;
  }
  return all;
};

/**
 * Fetches edited settled invoices, cancelled orders, and current staff roster
 * access snapshot (excluding secret PIN hashes).
 */
export const fetchAuditExceptionsAndStaff = async () => {
  const SAFE_STAFF_COLS =
    'id, email, full_name, role, is_active, must_change_password, has_pin, pin_failed_attempts, pin_locked_until, created_at';
  const SAFE_LEGACY_STAFF_COLS =
    'id, email, full_name, role, is_active, must_change_password, pin_failed_attempts, pin_locked_until, created_at';

  let [editedRes, cancelledRes, staffRes] = await Promise.all([
    supabase
      .from('orders')
      .select('id, invoice_number, order_type, table_name, customer_name, customer_phone, status, subtotal, discount_amount, tax_amount, total_amount, created_at, closed_at, updated_at')
      .eq('status', 'paid')
      .not('updated_at', 'is', null)
      .order('updated_at', { ascending: false })
      .limit(1000),
    supabase
      .from('orders')
      .select('id, invoice_number, order_type, table_name, customer_name, customer_phone, status, subtotal, discount_amount, tax_amount, total_amount, created_at, closed_at, updated_at')
      .eq('status', 'cancelled')
      .order('closed_at', { ascending: false })
      .limit(1000),
    supabase
      .from('staff')
      .select(SAFE_STAFF_COLS)
      .order('created_at', { ascending: true }),
  ]);

  if (staffRes.error && (staffRes.error.code === '42703' || staffRes.error.code === 'PGRST204' || /has_pin/i.test(staffRes.error.message || ''))) {
    staffRes = await supabase
      .from('staff')
      .select(SAFE_LEGACY_STAFF_COLS)
      .order('created_at', { ascending: true });
  }

  const failure = editedRes.error || cancelledRes.error || staffRes.error;
  if (failure) throw failure;

  const staffList = (staffRes.data || []).map((row) => ({
    email: row.email,
    full_name: row.full_name,
    role: row.role,
    is_active: row.is_active,
    must_change_password: row.must_change_password,
    has_pin: Boolean(row.has_pin),
    pin_failed_attempts: row.pin_failed_attempts,
    pin_locked_until: row.pin_locked_until,
    created_at: row.created_at,
  }));

  return {
    editedOrders: editedRes.data || [],
    cancelledOrders: cancelledRes.data || [],
    staffList,
  };
};
