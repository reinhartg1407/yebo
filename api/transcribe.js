// Turns a recording into text. The website sends the audio here; this checks the person's
// minutes, then passes the audio to the YEBO speech server (Meta Omnilingual ASR on a GPU).
import { json, fail, getUser, getProfile, secondsUsed, supabaseAdmin, thisMonth, FREE_SECONDS, env } from './_lib/server.js';

const MAX_BYTES = 4 * 1024 * 1024; // Vercel accepts up to 4.5 MB per request

export async function POST(request) {
  try {
    const user = await getUser(request);
    if (!user) return fail('Please sign in to dictate.', 401);

    const server = env('SPEECH_SERVER_URL');
    if (!server) return fail('The YEBO speech engine is not switched on yet.', 503);

    const profile = await getProfile(user.id);
    const used = await secondsUsed(user.id);
    if ((profile?.plan || 'free') === 'free' && used >= FREE_SECONDS)
      return json({ error: 'limit', message: 'You have used your 9 free minutes this month.' }, 402);

    const audio = await request.arrayBuffer();
    if (!audio.byteLength) return fail('No sound was received.');
    if (audio.byteLength > MAX_BYTES) return fail('That recording is too long. Please dictate in shorter parts.', 413);

    const url = new URL(request.url);
    const target = new URL('/transcribe', server);
    for (const k of ['lang', 'mine']) {
      const v = url.searchParams.get(k);
      if (v && /^[a-z,]{0,60}$/.test(v)) target.searchParams.set(k, v);
    }

    const res = await fetch(target, {
      method: 'POST',
      headers: {
        'content-type': request.headers.get('content-type') || 'application/octet-stream',
        authorization: 'Bearer ' + env('SPEECH_SERVER_TOKEN'),
      },
      body: audio,
    });
    if (!res.ok) return fail('The speech engine could not read that recording. Please try again.', 502);
    const out = await res.json(); // { text, language, languages, duration }

    // Count the minutes. Use the length the speech server measured, or the browser's guess.
    const guess = Number(url.searchParams.get('sec')) || 0;
    const seconds = Math.min(600, Math.max(0, Number(out.duration) || guess));
    await supabaseAdmin().rpc('add_usage', { p_user: user.id, p_month: thisMonth(), p_seconds: seconds });

    return json({ text: String(out.text || ''), language: out.language || null, languages: out.languages || [], seconds });
  } catch (e) {
    return fail(e.message || 'Something went wrong.', 500);
  }
}
