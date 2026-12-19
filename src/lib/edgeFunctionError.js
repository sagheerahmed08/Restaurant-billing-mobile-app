/**
 * Extracts structured JSON payloads and readable error messages from
 * `supabase.functions.invoke(...)` responses, including non-2xx HTTP replies
 * where Supabase returns `{ data: null, error: FunctionsHttpError }`.
 */
export const readEdgeFunctionResult = async (data, fnError) => {
  let payload = data && typeof data === 'object' ? data : null;

  if (!payload && fnError?.context) {
    try {
      const target = typeof fnError.context.clone === 'function'
        ? fnError.context.clone()
        : fnError.context;
      if (typeof target.json === 'function') {
        const parsed = await target.json();
        if (parsed && typeof parsed === 'object') payload = parsed;
      }
    } catch {
      // Response body was empty or not JSON; fall back to fnError.message.
    }
  }

  let errorMessage = '';
  if (payload?.error) {
    errorMessage = typeof payload.error === 'string'
      ? payload.error
      : JSON.stringify(payload.error);
  } else if (fnError?.message) {
    errorMessage = fnError.message;
  }

  return { payload, errorMessage };
};
