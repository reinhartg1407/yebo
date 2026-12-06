// Starts a payment: asks Paystack for a secure payment page and sends the person there.
import { json, fail, getUser, getProfile, PRICES, siteUrl, env } from '../_lib/server.js';
import { paystack } from '../_lib/paystack.js';

export async function POST(request) {
  try {
    const user = await getUser(request);
    if (!user) return fail('Please sign in first.', 401);
    const { plan, period } = await request.json().catch(() => ({}));
    const price = PRICES[plan];
    if (!price || !['monthly', 'yearly'].includes(period)) return fail('Unknown plan.');

    const profile = await getProfile(user.id);
    if (profile?.plan === plan && !profile.cancelled && profile.paystack_subscription_code)
      return fail('You are already on this plan.');

    // A Paystack "plan" makes it renew automatically. Without one it is a single payment.
    const planCode = env('PAYSTACK_PLAN_' + plan.toUpperCase() + '_' + period.toUpperCase());
    const tx = await paystack('/transaction/initialize', {
      method: 'POST',
      body: {
        email: user.email,
        amount: price[period],
        currency: 'ZAR',
        ...(planCode ? { plan: planCode } : {}),
        callback_url: siteUrl(request) + '/?paid=1',
        metadata: { user_id: user.id, plan, period },
      },
    });
    return json({ url: tx.authorization_url, reference: tx.reference });
  } catch (e) {
    return fail(e.message || 'Could not start the payment.', 500);
  }
}
