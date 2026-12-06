// Deletes the person's account and everything linked to it. Stops any subscription first.
import { json, fail, getUser, getProfile, supabaseAdmin } from '../_lib/server.js';
import { paystack } from '../_lib/paystack.js';

export async function POST(request) {
  try {
    const user = await getUser(request);
    if (!user) return fail('Please sign in first.', 401);
    const p = await getProfile(user.id);
    if (p?.paystack_subscription_code && p.paystack_email_token && !p.cancelled) {
      await paystack('/subscription/disable', { method: 'POST', body: { code: p.paystack_subscription_code, token: p.paystack_email_token } }).catch(() => {});
    }
    const { error } = await supabaseAdmin().auth.admin.deleteUser(user.id);
    if (error) throw error;
    return json({ ok: true });
  } catch (e) {
    return fail(e.message || 'Could not delete the account.', 500);
  }
}
