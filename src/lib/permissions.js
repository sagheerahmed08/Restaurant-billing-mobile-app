/**
 * Who may do what.
 *
 * One table, read by the UI to decide what to render and by the route guard to
 * decide what to admit. It is deliberately the only place these decisions are
 * written down: the previous arrangement scattered `isOwner` checks through
 * components, which is how Manager and Cashier ended up identical in practice
 * while the Staff screen claimed they differed.
 *
 * This table is a convenience, not a security boundary. Anything that must
 * actually be prevented is also enforced in the database by RLS -- a role check
 * in the client is advice to the interface, and a determined caller talks to
 * PostgREST directly.
 *
 * Levels:
 *   'full'    — allowed outright
 *   'limited' — allowed, but the interface asks for explicit confirmation
 *   'none'    — refused; the control is not rendered, the route is not admitted
 */

export const ROLES = ['owner', 'manager', 'cashier', 'server'];

export const ROLE_LABELS = {
  owner: 'Owner',
  manager: 'Manager',
  cashier: 'Cashier',
  server: 'Server',
};

export const ROLE_SUMMARIES = {
  owner: 'Full access, including staff, roles and deleting invoices',
  manager: 'Operations and reports; invoice edits only when granted',
  cashier: 'Front counter: orders, payments, menu and customers',
  server: 'Floor service: take orders and request bills, no payments',
};

const F = 'full';
const L = 'limited';
const N = 'none';

/*
  Order of columns: owner, manager, cashier, server.

  Two rows describe capabilities the app does not implement yet
  (reports.export, audit.view). They are listed so the table stays a complete
  statement of intent and the features arrive already gated, rather than being
  added later with no permission attached.
*/
const MATRIX = {
  'orders.take':        [F, F, F, F],
  'orders.settle':      [F, F, F, N],
  'orders.close_free':  [F, F, L, N],
  'menu.manage':        [F, F, F, N],
  'settings.shop':      [F, F, N, N],
  'customers.manage':   [F, F, F, L],
  'staff.view':         [F, F, N, N],
  'staff.manage':       [F, N, N, N],
  'staff.roles':        [F, N, N, N],
  'invoice.edit':       [F, N, N, N],
  'invoice.delete':     [F, N, N, N],
  'invoice.void':       [F, F, L, N],
  'reports.view':       [F, F, F, N],
  'reports.export':     [F, F, N, N],
  'audit.view':         [F, F, N, N],
  // A server reaches Settings only to see their own account and sign out --
  // the rows themselves are capability-filtered, so they get App Preferences,
  // support and Logout, and nothing that configures the restaurant. Without
  // this they had no way to log out at all, Logout living on that page.
  'settings.access':    [F, F, L, L],
};

export const CAPABILITY_LABELS = {
  'orders.take': 'Take orders, modify orders',
  'orders.settle': 'Settle bills / accept payment',
  'orders.close_free': 'Close order without charging',
  'menu.manage': 'Add/edit/delete menu items',
  'settings.shop': 'Edit shop settings (tax, printer)',
  'customers.manage': 'Customers (view & add)',
  'staff.view': 'View staff list',
  'staff.manage': 'Add/deactivate staff',
  'staff.roles': 'Change staff roles',
  'invoice.edit': 'Edit settled invoice',
  'invoice.delete': 'Delete settled invoice',
  'invoice.void': 'Void/cancel invoice',
  'reports.view': 'View reports',
  'reports.export': 'Export reports',
  'audit.view': 'Audit logs',
  'settings.access': 'Access settings',
};

export const CAPABILITIES = Object.keys(MATRIX);

/**
 * The raw level a role holds for a capability: 'full' | 'limited' | 'none'.
 * Non-owner staff can individually hold `can_edit_invoices` granted by an owner
 * in Users & Staff (`staff.can_edit_invoices`), while `invoice.delete` stays
 * strictly owner-only.
 */
export const levelFor = (role, capability, staff = null) => {
  const row = MATRIX[capability];
  if (!row) return N;                       // unknown capability: refuse rather than guess
  const column = ROLES.indexOf(role);
  if (column === -1) return N;              // unknown or absent role: refuse
  if (capability === 'invoice.edit' && role !== 'owner' && staff?.can_edit_invoices === true) {
    return F;
  }
  return row[column];
};

/** True when the role may perform the capability at all, limited or not. */
export const can = (role, capability, staff = null) => levelFor(role, capability, staff) !== N;

/** True when the role may, but the interface should confirm first. */
export const isLimited = (role, capability, staff = null) => levelFor(role, capability, staff) === L;

/**
 * Routes a role may open. Anything not listed is available to every signed-in
 * staff member; anything listed is admitted only if the role holds it.
 */
export const ROUTE_CAPABILITY = [
  ['/settings/account', 'settings.access'],
  ['/settings/audit', 'audit.view'],
  ['/settings/staff', 'staff.view'],
  ['/settings/restaurant', 'settings.shop'],
  ['/settings/payments', 'settings.shop'],
  ['/settings/printer', 'settings.shop'],
  ['/settings/appearance', 'settings.access'],
  ['/settings', 'settings.access'],
  ['/reports', 'reports.view'],
  ['/menu', 'menu.manage'],
];

/** The capability guarding a path, or null when the path is open to all staff. */
export const capabilityForPath = (pathname) => {
  const match = ROUTE_CAPABILITY.find(([prefix]) => pathname === prefix || pathname.startsWith(prefix + '/'));
  return match ? match[1] : null;
};
