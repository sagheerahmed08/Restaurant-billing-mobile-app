import { describe, expect, it } from 'vitest';
import { CAPABILITIES, can, capabilityForPath, levelFor } from './permissions';

describe('permissions fail-closed behaviour', () => {
  it('refuses every capability when role is null, undefined, or unknown', () => {
    for (const invalidRole of [null, undefined, '', 'guest', 'superadmin']) {
      for (const cap of CAPABILITIES) {
        expect(levelFor(invalidRole, cap)).toBe('none');
        expect(can(invalidRole, cap)).toBe(false);
      }
    }
  });

  it('refuses unknown capabilities even for owner', () => {
    expect(levelFor('owner', 'nonexistent.cap')).toBe('none');
    expect(can('owner', 'nonexistent.cap')).toBe(false);
  });

  it('allows owner to manage staff and servers to take orders only', () => {
    expect(can('owner', 'staff.manage')).toBe(true);
    expect(can('server', 'orders.take')).toBe(true);
    expect(can('server', 'orders.settle')).toBe(false);
    expect(can('server', 'staff.manage')).toBe(false);
    expect(capabilityForPath('/settings/audit')).toBe('audit.view');
    expect(can('owner', 'audit.view')).toBe(true);
    expect(can('cashier', 'audit.view')).toBe(false);
  });
});
