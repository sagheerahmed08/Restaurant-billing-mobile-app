
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://ttccjomkarpwmbmvljhk.supabase.co';
const supabaseAnonKey = 'sb_publishable_g4bcmk3yynqZNnRiWorVyQ_6gHHmO1q';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

/**
 * A throwaway client used only to create someone else's account.
 *
 * signUp signs the new account in and stores its session, which on the shared
 * client would silently swap the owner for the cashier they just created.
 * This one keeps its own storage key and persists nothing, so the owner's
 * session on the main client is left alone.
 */
export const createProvisioningClient = () => createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storageKey: 'digibill-provisioning',
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});
