// Cancel (stop renewing) or resume the person's subscription.
import { json, fail, getUser, getProfile, supabaseAdmin } from '../_lib/server.js';
import { paystack } from '../_lib/paystack.js';

export async function POST(request) {
  try {
    const user = await getUser(request);
    if (!user) return fail('Please sign in first.', 401);
    const { resume } = await request.json().catch(() => ({}));
    const p = await getProfile(user.id);
    if (!p || p.plan === 'free') return fail('You are on the free plan.');
    if (p.paystack_subscription_code && p.paystack_email_token) {
      await paystack(resume ? '/subscription/enable' : '/subscription/disable', {
        method: 'POST', body: { code: p.paystack_subscription_code, token: p.paystack_email_token },
      });
    }
    await supabaseAdmin().from('profiles').update({ cancelled: !resume }).eq('id', user.id);
    return json({ ok: true });
  } catch (e) {
    return fail(e.message || 'Could not change the plan.', 500);
  }
}
