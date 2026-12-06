// After Paystack sends the person back, double-check the payment with Paystack before upgrading.
import { json, fail, getUser } from '../_lib/server.js';
import { paystack, applyCharge } from '../_lib/paystack.js';

export async function POST(request) {
  try {
    const user = await getUser(request);
    if (!user) return fail('Please sign in first.', 401);
    const { reference } = await request.json().catch(() => ({}));
    if (!reference || !/^[\w.=-]{1,100}$/.test(reference)) return fail('Missing payment reference.');
    const tx = await paystack('/transaction/verify/' + encodeURIComponent(reference));
    if (tx.status !== 'success') return json({ ok: false, status: tx.status });
    if (tx.metadata?.user_id && tx.metadata.user_id !== user.id) return fail('This payment belongs to another account.', 403);
    await applyCharge(tx);
    return json({ ok: true });
  } catch (e) {
    return fail(e.message || 'Could not check the payment.', 500);
  }
}
