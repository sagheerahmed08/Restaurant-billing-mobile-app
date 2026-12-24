import { describe, it, expect, vi, beforeEach } from 'vitest';

const { rpcMock, fromMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
  fromMock: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: rpcMock,
    from: fromMock,
  },
}));

import { fetchAuditExceptionsAndStaff } from './auditExportFetch';

describe('fetchAuditExceptionsAndStaff', () => {
  beforeEach(() => {
    rpcMock.mockReset();
    fromMock.mockReset();
  });

  it('requests safe staff columns (has_pin, never pin_hash)', async () => {
    const staffSelectSpy = vi.fn(() => ({
      order: vi.fn().mockResolvedValue({
        data: [
          {
            email: 'owner@digidine.in',
            full_name: 'Owner',
            role: 'owner',
            is_active: true,
            must_change_password: false,
            has_pin: true,
            pin_failed_attempts: 0,
            pin_locked_until: null,
            created_at: '2026-01-01T00:00:00Z',
          },
        ],
        error: null,
      }),
    }));

    fromMock.mockImplementation((table) => {
      if (table === 'orders') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              not: vi.fn(() => ({
                order: vi.fn(() => ({
                  limit: vi.fn().mockResolvedValue({ data: [], error: null }),
                })),
              })),
              order: vi.fn(() => ({
                limit: vi.fn().mockResolvedValue({ data: [], error: null }),
              })),
            })),
          })),
        };
      }
      if (table === 'staff') {
        return { select: staffSelectSpy };
      }
      throw new Error(`Unexpected table ${table}`);
    });

    const result = await fetchAuditExceptionsAndStaff();
    const selectedCols = staffSelectSpy.mock.calls[0][0];
    expect(selectedCols).toContain('has_pin');
    expect(selectedCols).not.toContain('pin_hash');
    expect(selectedCols).not.toBe('*');
    expect(result.staffList[0].has_pin).toBe(true);
  });

  it('falls back to legacy safe columns (still never pin_hash) if has_pin is missing', async () => {
    const staffSelectSpy = vi
      .fn()
      .mockImplementationOnce(() => ({
        order: vi.fn().mockResolvedValue({
          data: null,
          error: { code: '42703', message: 'column staff.has_pin does not exist' },
        }),
      }))
      .mockImplementationOnce(() => ({
        order: vi.fn().mockResolvedValue({
          data: [{ email: 'cashier@digidine.in', role: 'cashier', is_active: true }],
          error: null,
        }),
      }));

    fromMock.mockImplementation((table) => {
      if (table === 'orders') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              not: vi.fn(() => ({
                order: vi.fn(() => ({
                  limit: vi.fn().mockResolvedValue({ data: [], error: null }),
                })),
              })),
              order: vi.fn(() => ({
                limit: vi.fn().mockResolvedValue({ data: [], error: null }),
              })),
            })),
          })),
        };
      }
      return { select: staffSelectSpy };
    });

    const result = await fetchAuditExceptionsAndStaff();
    expect(staffSelectSpy).toHaveBeenCalledTimes(2);
    expect(staffSelectSpy.mock.calls[1][0]).not.toContain('pin_hash');
    expect(result.staffList[0].has_pin).toBe(false);
  });
});
