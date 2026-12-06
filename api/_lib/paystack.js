// Talking to Paystack (the payment company). Uses the secret key, so server only.
import crypto from 'node:crypto';
import { env, supabaseAdmin, PRICES } from './server.js';

const BASE = env('PAYSTACK_API_BASE') || 'https://api.paystack.co'; // can be changed only for testing

export async function paystack(path, { method = 'GET', body } = {}) {
  const key = env('PAYSTACK_SECRET_KEY');
  if (!key) throw new Error('Paystack is not set up yet');
  const res = await fetch(BASE + path, {
    method,
    headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok || out.status === false) throw new Error(out.message || 'Paystack request failed');
  return out.data;
}

// Paystack signs every webhook with your secret key. This checks the signature is real.
export function validSignature(rawBody, signature) {
  const key = env('PAYSTACK_SECRET_KEY');
  if (!key || !signature) return false;
  const expected = crypto.createHmac('sha512', key).update(rawBody).digest('hex');
  const a = Buffer.from(expected), b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const addPeriod = (period, from = new Date()) => {
  const d = new Date(from);
  d.setMonth(d.getMonth() + (period === 'yearly' ? 12 : 1));
  return d.toISOString();
};

// Called after a successful charge (from the verify page or the webhook). Safe to call twice.
export async function applyCharge(tx) {
  if (!tx || tx.status !== 'success') return null;
  const db = supabaseAdmin();
  const meta = tx.metadata && typeof tx.metadata === 'object' ? tx.metadata : {};
  const customer = tx.customer?.customer_code;

  // Find the person: from our own note on the payment, or (for automatic renewals) by Paystack customer.
  let userId = meta.user_id;
  if (!userId && customer) {
    const { data } = await db.from('profiles').select('id').eq('paystack_customer_code', customer).maybeSingle();
    userId = data?.id;
  }
  if (!userId) return null;

  const { data: profile } = await db.from('profiles').select('period').eq('id', userId).single();
  const plan = PRICES[meta.plan] ? meta.plan : 'pro';
  const period = meta.period === 'yearly' || meta.period === 'monthly' ? meta.period : (profile?.period || 'monthly');

  const { error: dup } = await db.from('payments').insert({
    user_id: userId,
    reference: tx.reference,
    description: PRICES[plan].name + ', ' + period,
    amount_cents: tx.amount,
    currency: tx.currency || 'ZAR',
    paid_at: tx.paid_at || new Date().toISOString(),
  });
  if (dup && dup.code === '23505') return userId; // already recorded

  await db.from('profiles').update({
    plan, period, cancelled: false,
    renews_at: addPeriod(period, tx.paid_at || new Date()),
    ...(customer ? { paystack_customer_code: customer } : {}),
  }).eq('id', userId);
  return userId;
}
