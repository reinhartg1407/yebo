// Gives the website and app the PUBLIC settings they need. Never put secret keys here.
import { json, env } from './_lib/server.js';

export function GET() {
  return json({
    supabaseUrl: env('SUPABASE_URL'),
    supabaseAnonKey: env('SUPABASE_ANON_KEY'),
    speechReady: Boolean(env('SPEECH_SERVER_URL')),
    testMode: !env('PAYSTACK_SECRET_KEY').startsWith('sk_live_'),
  });
}
