// Shared by the website (/) and the web app (/app): one login, one set of settings.
// Supabase's browser library, bundled into public/vendor by `npm run vendor` so the site needs no outside CDN.
import { createClient } from '/vendor/supabase.js';

export const FREE_MIN = 9;
export const PLAN_NAMES = { free: 'Free', pro: 'Pro', team: 'Teams and schools' };
export const DEFAULT_SHORTCUT = { ctrl: true, alt: false, shift: true, meta: false, code: 'Space', mode: 'toggle' };

let cfg = null, sb = null;

// Loads the public settings from the server. Returns null if Supabase is not set up yet.
export async function init() {
  if (cfg) return sb;
  try { cfg = await (await fetch('/api/config')).json(); } catch { cfg = {}; }
  if (cfg.supabaseUrl && cfg.supabaseAnonKey) sb = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
  return sb;
}
export const config = () => cfg || {};
export const supabase = () => sb;

export async function session() {
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session;
}

// Calls one of our own server functions with the person's login attached.
export async function api(path, body, { raw = false, query = '' } = {}) {
  const s = await session();
  const headers = s ? { authorization: 'Bearer ' + s.access_token } : {};
  let init = { method: 'POST', headers };
  if (raw) { init.body = body; headers['content-type'] = body.type || 'application/octet-stream'; }
  else { init.body = JSON.stringify(body || {}); headers['content-type'] = 'application/json'; }
  const res = await fetch(path + query, init);
  const out = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(out.message || out.error || 'Something went wrong.'); e.status = res.status; e.code = out.error; throw e; }
  return out;
}

// Everything about the signed-in person: profile, minutes this month and payments.
export async function loadMe() {
  const s = await session();
  if (!s) return null;
  const uid = s.user.id, month = new Date().toISOString().slice(0, 7);
  const [p, u, pay] = await Promise.all([
    sb.from('profiles').select('*').eq('id', uid).single(),
    sb.from('usage').select('seconds').eq('user_id', uid).eq('month', month).maybeSingle(),
    sb.from('payments').select('*').eq('user_id', uid).order('paid_at', { ascending: false }),
  ]);
  const profile = p.data || { id: uid, name: s.user.user_metadata?.name || '', email: s.user.email, plan: 'free', languages: [], shortcut: DEFAULT_SHORTCUT };
  return { ...profile, email: profile.email || s.user.email, seconds: Number(u.data?.seconds || 0), payments: pay.data || [] };
}

// Saves settings that the person is allowed to change (languages, shortcut, name, phone-app note).
export async function saveSettings(id, patch) {
  if (!sb) return;
  const { error } = await sb.from('profiles').update(patch).eq('id', id);
  if (error) throw error;
}

export const fmtDate = d => d ? new Date(d).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
export const money = cents => 'R ' + (cents / 100).toLocaleString('en-ZA', { maximumFractionDigits: 2 });
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Shortcut helpers, shared so the website and app show keys the same way.
export const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const keyName = c => c === 'Space' ? 'Space' : c.startsWith('Key') ? c.slice(3) : c.startsWith('Digit') ? c.slice(5) : c.startsWith('Numpad') ? 'Num ' + c.slice(6) : c.replace(/^Arrow/, '').replace(/(Left|Right)$/, '');
export function keyParts(h) {
  const p = [];
  if (h.ctrl) p.push('Ctrl'); if (h.alt) p.push(isMac ? 'Option' : 'Alt'); if (h.shift) p.push('Shift'); if (h.meta) p.push(isMac ? 'Cmd' : 'Win');
  p.push(keyName(h.code)); return p;
}
// Turns a key press into a shortcut, or returns an error message for the person.
export function shortcutFromEvent(e) {
  const fkey = /^F\d{1,2}$/.test(e.code);
  if (!fkey && !(e.ctrlKey || e.altKey || e.metaKey))
    return { error: 'Add Ctrl, ' + (isMac ? 'Option or Cmd' : 'Alt or Win') + ' (or use a key like F2), so normal typing still works. Try again.' };
  const h = { ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey, meta: e.metaKey, code: e.code };
  const str = keyParts(h).join('+');
  if (['Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Ctrl+Z', 'Ctrl+A', 'Ctrl+S', 'Ctrl+P', 'Alt+F4', 'Ctrl+W', 'Ctrl+T', 'Ctrl+Q', 'Ctrl+N'].includes(str))
    return { error: str.replace(/\+/g, ' + ') + ' is already used for something else on most computers. Please pick another.' };
  return { hot: h };
}
export const isModifier = e => /^(Control|Alt|Shift|Meta|OS)/.test(e.code) || ['Control', 'Alt', 'Shift', 'Meta'].includes(e.key);

export const mailOk = m => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m);

// Friendly words for Supabase login errors.
export function authMessage(err) {
  const m = String(err?.message || err || '');
  if (/invalid login/i.test(m)) return 'That email and password do not match. Please try again.';
  if (/already registered|already been registered/i.test(m)) return 'There is already an account with this email. Try signing in.';
  if (/email not confirmed/i.test(m)) return 'Please open the email we sent you and press the link to confirm your account first.';
  if (/rate limit/i.test(m)) return 'Too many tries. Please wait a minute and try again.';
  if (/password/i.test(m)) return 'Please choose a stronger password (at least 8 characters).';
  return m || 'Something went wrong. Please try again.';
}
