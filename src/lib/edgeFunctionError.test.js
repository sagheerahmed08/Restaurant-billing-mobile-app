import { describe, it, expect } from 'vitest';
import { readEdgeFunctionResult } from './edgeFunctionError';

describe('readEdgeFunctionResult', () => {
  it('reads payload when data is present', async () => {
    const res = await readEdgeFunctionResult({ ok: true, id: 1 }, null);
    expect(res).toEqual({ payload: { ok: true, id: 1 }, errorMessage: '' });
  });

  it('extracts JSON body from FunctionsHttpError context on non-2xx responses', async () => {
    const fnError = {
      message: 'Edge Function returned a non-2xx status code',
      context: new Response(JSON.stringify({ ok: false, reason: 'locked', attempts_remaining: 0 }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    };
    const res = await readEdgeFunctionResult(null, fnError);
    expect(res.payload).toEqual({ ok: false, reason: 'locked', attempts_remaining: 0 });
    expect(res.errorMessage).toBe('Edge Function returned a non-2xx status code');
  });

  it('returns error field from parsed JSON error payload', async () => {
    const fnError = {
      message: 'Edge Function returned a non-2xx status code',
      context: new Response(JSON.stringify({ error: 'Verify two-factor authentication (AAL2)' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      }),
    };
    const res = await readEdgeFunctionResult(null, fnError);
    expect(res.errorMessage).toBe('Verify two-factor authentication (AAL2)');
  });

  it('falls back to fnError.message when context body is not JSON', async () => {
    const fnError = {
      message: 'Failed to send a request to the Edge Function',
      context: new Response('Bad Gateway', { status: 502 }),
    };
    const res = await readEdgeFunctionResult(null, fnError);
    expect(res.payload).toBeNull();
    expect(res.errorMessage).toBe('Failed to send a request to the Edge Function');
  });
});
