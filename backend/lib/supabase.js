import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)) });

const requiredEnvironment = [
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY'
];

const missingEnvironment = requiredEnvironment.filter((key) => !process.env[key]);
const publicKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY;
if (!publicKey) {
  missingEnvironment.push('SUPABASE_PUBLISHABLE_KEY (or SUPABASE_ANON_KEY)');
}
if (missingEnvironment.length > 0) {
  throw new Error(`Missing required backend environment variables: ${missingEnvironment.join(', ')}`);
}

const supabaseUrl = process.env.SUPABASE_URL;
const authOptions = {
  autoRefreshToken: false,
  persistSession: false,
  detectSessionInUrl: false
};

export const authSupabase = createClient(
  supabaseUrl,
  publicKey,
  { auth: authOptions }
);

export function createUserAuthClient() {
  return createClient(supabaseUrl, publicKey, { auth: authOptions });
}

export const adminSupabase = createClient(
  supabaseUrl,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: authOptions }
);
