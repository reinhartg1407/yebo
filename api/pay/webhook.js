// Paystack calls this address by itself whenever something happens with a payment or subscription.
// Set it in Paystack: Settings > API Keys & Webhooks > Webhook URL = https://<your-site>/api/pay/webhook
import { json, supabaseAdmin } from '../_lib/server.js';
import { validSignature, applyCharge } from '../_lib/paystack.js';

export async function POST(request) {
  const raw = await request.text();
  if (!validSignature(raw, request.headers.get('x-paystack-signature'))) return json({ error: 'bad signature' }, 401);

  let event;
  try { event = JSON.parse(raw); } catch { return json({ error: 'bad body' }, 400); }
  const d = event.data || {};
  const db = supabaseAdmin();
  const byCustomer = code => db.from('profiles').select('id').eq('paystack_customer_code', code).maybeSingle();

  try {
    switch (event.event) {
      case 'charge.success':
        await applyCharge(d);
        break;
      case 'subscription.create': {
        // Remember the subscription so the person can cancel it from their account page.
        const { data: p } = await byCustomer(d.customer?.customer_code);
        if (p) await db.from('profiles').update({
          paystack_subscription_code: d.subscription_code,
          paystack_email_token: d.email_token,
          ...(d.next_payment_date ? { renews_at: d.next_payment_date } : {}),
        }).eq('id', p.id);
        break;
      }
      case 'subscription.not_renew': {
        const { data: p } = await byCustomer(d.customer?.customer_code);
        if (p) await db.from('profiles').update({ cancelled: true }).eq('id', p.id);
        break;
      }
      case 'subscription.disable': {
        // The paid time is over (or payment failed for good): back to Free.
        const { data: p } = await byCustomer(d.customer?.customer_code);
        if (p) await db.from('profiles').update({ plan: 'free', cancelled: false, renews_at: null, paystack_subscription_code: null, paystack_email_token: null }).eq('id', p.id);
        break;
      }
    }
  } catch (e) {
    console.error('webhook', event.event, e);
    return json({ error: 'failed' }, 500); // Paystack will try again later
  }
  return json({ ok: true });
}
