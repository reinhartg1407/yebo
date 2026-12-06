// Translates text into another language. Uses the speech server's /translate address
// (for example Meta NLLB on the same GPU). Off until the speech server is set up.
import { json, fail, getUser, env } from './_lib/server.js';

export async function POST(request) {
  try {
    const user = await getUser(request);
    if (!user) return fail('Please sign in to translate.', 401);
    const server = env('SPEECH_SERVER_URL');
    if (!server) return fail('Translation is not switched on yet.', 503);
    const { text, to } = await request.json().catch(() => ({}));
    if (!text || typeof text !== 'string' || text.length > 5000) return fail('Please send some text, up to 5000 letters.');
    if (!to || typeof to !== 'string' || to.length > 20) return fail('Please choose a language.');
    const res = await fetch(new URL('/translate', server), {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + env('SPEECH_SERVER_TOKEN') },
      body: JSON.stringify({ text, to }),
    });
    if (!res.ok) return fail('The translation did not finish. Please try again.', 502);
    const out = await res.json();
    return json({ text: String(out.text || '') });
  } catch (e) {
    return fail(e.message || 'Something went wrong.', 500);
  }
}
