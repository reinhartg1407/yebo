// Shared helpers for the server functions in /api.
// Files in folders starting with "_" are not turned into web addresses by Vercel.
import { createClient } from '@supabase/supabase-js';

const env = name => (process.env[name] || '').trim();

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export const fail = (message, status = 400) => json({ error: message }, status);

// Prices live on the server so nobody can change them in their browser.
// Amounts are in cents (R 79 = 7900). These are still placeholders until pricing is decided.
export const PRICES = {
  pro: { name: 'Pro', monthly: 7900, yearly: 79000 },
};
export const FREE_SECONDS = 9 * 60;

export const thisMonth = () => new Date().toISOString().slice(0, 7);

let admin;
// Supabase client with the secret service key. Only ever used on the server.
export function supabaseAdmin() {
  if (!env('SUPABASE_URL') || !env('SUPABASE_SERVICE_ROLE_KEY')) throw new Error('Supabase is not set up yet');
  admin ??= createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
  return admin;
}

// Works out who is calling from the "Authorization: Bearer <token>" header the site sends.
export async function getUser(request) {
  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data, error } = await supabaseAdmin().auth.getUser(token);
  return error ? null : data.user;
}

export async function getProfile(userId) {
  const { data } = await supabaseAdmin().from('profiles').select('*').eq('id', userId).single();
  return data;
}

export async function secondsUsed(userId) {
  const { data } = await supabaseAdmin().from('usage').select('seconds').eq('user_id', userId).eq('month', thisMonth()).maybeSingle();
  return Number(data?.seconds || 0);
}

export function siteUrl(request) {
  return env('SITE_URL') || new URL(request.url).origin;
}

export { env };
