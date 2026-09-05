
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://ttccjomkarpwmbmvljhk.supabase.co';
const supabaseAnonKey = 'sb_publishable_g4bcmk3yynqZNnRiWorVyQ_6gHHmO1q';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
