// The YEBO web app: press Dictate, talk, get your words in the right script.
// Speech goes to /api/transcribe, which passes it on to the YEBO speech server.
import { init, config, supabase, api, loadMe, saveSettings, keyParts, shortcutFromEvent, isModifier, mailOk, authMessage, FREE_MIN, PLAN_NAMES, DEFAULT_SHORTCUT, fmtDate } from './yebo.js';
import { afr, world, ALL, MAX_MINE, CC } from './languages.js';

const $ = id => document.getElementById(id);
const mic = $('mic'), micLabel = $('micLabel'), status = $('status'), text = $('text'), partial = $('partial'), langSel = $('lang');
const found = $('found'), meta = $('meta');
const setStatus = m => { status.textContent = m; };
function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 1800); }
function banner(html) { $('banner').innerHTML = html; $('banner').classList.toggle('hidden', !html); }

let me = null; // the signed-in person, or null

// Language pickers
function addGroup(sel, label, list, useCode = true) {
  const g = document.createElement('optgroup'); g.label = label;
  for (const [c, n] of list) { const o = document.createElement('option'); o.value = useCode ? c : n; o.textContent = n; g.append(o); }
  sel.append(g);
}
{ const o = document.createElement('option'); o.value = ''; o.textContent = 'Auto-detect (any language)'; langSel.append(o); }
addGroup(langSel, 'African languages', afr); addGroup(langSel, 'World languages', world);

// My languages: saved on the account when signed in, otherwise on this device
let mine = [];
try { mine = JSON.parse(localStorage.getItem('yebo.mine') || '[]').filter(c => ALL.has(c)).slice(0, MAX_MINE); } catch {}
async function saveMine() {
  try { localStorage.setItem('yebo.mine', JSON.stringify(mine)); } catch {}
  if (me) try { await saveSettings(me.id, { languages: mine }); me.languages = [...mine]; } catch { toast('Could not save to your account'); }
}
function mineGroup(sel, before) {
  const old = sel.querySelector('optgroup[data-mine]'); const keep = sel.value; if (old) old.remove();
  if (mine.length) {
    const g = document.createElement('optgroup'); g.label = 'My languages'; g.dataset.mine = '1';
    for (const c of mine) { const o = document.createElement('option'); o.value = c; o.textContent = ALL.get(c); g.append(o); }
    sel.insertBefore(g, sel.children[before] || null);
  }
  sel.value = keep; if (sel.selectedIndex < 0) sel.selectedIndex = 0;
}
function drawMine() {
  const box = $('mine'); box.textContent = '';
  for (const c of mine) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'chipx'; b.setAttribute('aria-label', 'Remove ' + ALL.get(c));
    b.append(ALL.get(c)); const x = document.createElement('span'); x.textContent = '×'; x.setAttribute('aria-hidden', 'true'); b.append(x);
    b.onclick = () => { mine = mine.filter(m => m !== c); saveMine(); drawMine(); toast('Removed ' + ALL.get(c)); }; box.append(b);
  }
  const add = $('addMine'); add.textContent = '';
  const o0 = document.createElement('option'); o0.value = ''; o0.textContent = mine.length >= MAX_MINE ? '5 of 5 chosen' : '+ Add a language'; add.append(o0);
  for (const [label, list] of [['African languages', afr], ['World languages', world]]) addGroup(add, label, list.filter(([c]) => !mine.includes(c)));
  add.disabled = mine.length >= MAX_MINE;
  $('mineHint').textContent = mine.length ? 'YEBO listens for these first, and still catches any other language you speak.' : 'Pick up to 5 languages you speak most. YEBO will listen for these first.';
  mineGroup(langSel, 1); mineGroup(toSel, 0);
}
$('addMine').addEventListener('change', e => { const c = e.target.value; if (c && !mine.includes(c) && mine.length < MAX_MINE) { mine.push(c); saveMine(); toast('Added ' + ALL.get(c)); } drawMine(); });

// Flags of every country
{
  let names = null; try { names = new Intl.DisplayNames(['en'], { type: 'region' }); } catch {}
  const flagOf = c => String.fromCodePoint(...[...c].map(ch => 0x1F1E6 + ch.charCodeAt(0) - 65));
  const fb = $('flags');
  for (const f of CC.map(c => ({ c, n: names ? names.of(c) : c })).sort((a, b) => a.n.localeCompare(b.n))) {
    const s = document.createElement('span'); s.textContent = flagOf(f.c); s.title = f.n; s.setAttribute('aria-label', f.n); fb.append(s);
  }
  $('nFlags').textContent = CC.length;
}

// Recording: the browser records the microphone, then we send the sound to the speech engine.
const MAX_SEC = 240; // Vercel takes up to about 4.5 MB per request; 4 minutes fits easily
let rec = null, chunks = [], listening = false, working = false, t0 = 0, stopTimer = 0, stream = null;
const canRecord = !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);

function drawMic() {
  mic.classList.toggle('on', listening);
  micLabel.textContent = listening ? 'Stop' : working ? 'Wait…' : 'Dictate';
  mic.setAttribute('aria-label', listening ? 'Stop dictating' : 'Start dictating');
  mic.disabled = working;
}
function readyText() {
  if (!canRecord) return 'This browser cannot record sound. Try Chrome, Edge, Firefox or Safari.';
  if (!supabase()) return 'Dictation is not switched on yet. You can still type below.';
  if (!me) return 'Sign in to start dictating. It is free to try.';
  if (!config().speechReady) return 'The YEBO speech engine is not switched on yet. You can still type below.';
  return 'Press Dictate and start talking.';
}
function overLimit() { return !!me && (me.plan || 'free') === 'free' && me.seconds >= FREE_MIN * 60; }
function checkLimit() { $('limitNote').classList.toggle('hidden', !overLimit()); }

async function startDictation() {
  if (listening || working) return;
  if (!me) { location.hash = 'account'; toast('Sign in first'); return; }
  if (!config().speechReady) { setStatus(readyText()); return; }
  if (overLimit()) { checkLimit(); setStatus('You have used your free minutes this month.'); return; }
  try {
    setStatus('Opening the microphone…');
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
  } catch (e) {
    setStatus(e && e.name === 'NotAllowedError' ? 'The microphone is switched off for this page. Allow it in the browser bar, or type below.' : 'Could not open the microphone. Please check it is plugged in.');
    return;
  }
  const type = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find(t => MediaRecorder.isTypeSupported?.(t)) || '';
  rec = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32000 } : undefined);
  chunks = [];
  rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
  rec.onstop = () => send(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }), (Date.now() - t0) / 1000);
  rec.start(1000); t0 = Date.now(); listening = true; drawMic();
  setStatus('Listening… press Stop when you are done.');
  stopTimer = setTimeout(() => { toast('4 minute limit reached'); stopDictation(); }, MAX_SEC * 1000);
}
function stopDictation() {
  if (!listening) return;
  clearTimeout(stopTimer); listening = false;
  try { rec.stop(); } catch {}
  stream?.getTracks().forEach(t => t.stop());
  working = true; drawMic(); setStatus('Writing down your words…');
}
async function send(blob, sec) {
  try {
    const q = new URLSearchParams({ sec: String(Math.round(sec)) });
    if (langSel.value) q.set('lang', langSel.value);
    if (mine.length) q.set('mine', mine.join(','));
    const out = await api('/api/transcribe', blob, { raw: true, query: '?' + q });
    let v = out.text || '';
    if (text.value.trim() && v) v = (/\s$/.test(text.value) ? '' : ' ') + v;
    text.value += v;
    showLanguages(out);
    me.seconds += out.seconds || 0; drawAcct(); checkLimit();
    setStatus(v ? 'Done. Press Dictate to add more.' : 'We did not catch any words. Please try again a little closer to the microphone.');
  } catch (e) {
    if (e.status === 402) { me.seconds = FREE_MIN * 60; checkLimit(); setStatus('You have used your free minutes this month.'); }
    else setStatus(e.message || 'Something went wrong. Please try again.');
  } finally { working = false; drawMic(); }
}
function showLanguages(out) {
  found.textContent = ''; meta.textContent = '';
  const list = Array.isArray(out.languages) && out.languages.length ? out.languages : out.language ? [{ code: out.language }] : [];
  for (const l of list.slice(0, 4)) {
    const t = document.createElement('span'); t.className = 'tag'; t.textContent = String(l.name || ALL.get(l.code) || l.code || '?');
    const pct = Math.round((+l.share || 0) * 100);
    if (pct && list.length > 1) { const s = document.createElement('small'); s.textContent = pct + '%'; t.append(s); }
    found.append(t);
  }
  if (list.length > 1) meta.textContent = 'Mixed languages';
}
mic.addEventListener('click', () => { listening ? stopDictation() : startDictation(); });

// Shortcut: the key combination that starts dictation (saved on the account)
let hot = { ...DEFAULT_SHORTCUT }, capturing = false, held = false;
try { const h = JSON.parse(localStorage.getItem('yebo.hotkey') || 'null'); if (h && h.code) hot = { ...hot, ...h }; } catch {}
async function saveHot() {
  try { localStorage.setItem('yebo.hotkey', JSON.stringify(hot)); } catch {}
  if (me) try { await saveSettings(me.id, { shortcut: hot }); me.shortcut = { ...hot }; } catch { toast('Could not save to your account'); }
}
function drawKey() {
  const k = $('keyNow'); k.textContent = '';
  keyParts(hot).forEach((t, i) => { if (i) k.append(' + '); const e = document.createElement('kbd'); e.textContent = t; k.append(e); });
  $('keyhint').textContent = canRecord ? 'or ' + (hot.mode === 'hold' ? 'hold ' : 'press ') + keyParts(hot).join(' + ') : '';
  for (const r of document.querySelectorAll('input[name=mode]')) r.checked = r.value === hot.mode;
}
const matches = e => e.code === hot.code && e.ctrlKey === !!hot.ctrl && e.altKey === !!hot.alt && e.shiftKey === !!hot.shift && e.metaKey === !!hot.meta;
$('setKey').addEventListener('click', () => { capturing = true; $('setKey').classList.add('wait'); $('setKey').textContent = 'Press your keys…'; $('keyMsg').textContent = 'Press the key combination you want. Press Esc to cancel.'; });
for (const r of document.querySelectorAll('input[name=mode]')) r.addEventListener('change', () => { hot.mode = r.value; saveHot(); drawKey(); toast(hot.mode === 'hold' ? 'Hold to talk' : 'Press once to start'); });
function endCapture(msg) { capturing = false; $('setKey').classList.remove('wait'); $('setKey').textContent = 'Change shortcut'; $('keyMsg').textContent = msg; }
document.addEventListener('keydown', e => {
  if (capturing) {
    e.preventDefault();
    if (isModifier(e)) return;
    if (e.code === 'Escape') { endCapture('No change. Works while this page is open and selected.'); return; }
    const r = shortcutFromEvent(e);
    if (r.error) { $('keyMsg').textContent = r.error; return; }
    hot = { ...r.hot, mode: hot.mode }; saveHot(); drawKey();
    endCapture('Saved. Works while this page is open and selected. In the desktop app it will work from any program.'); toast('Shortcut saved'); return;
  }
  if (!matches(e)) return;
  e.preventDefault(); if (e.repeat) return;
  if (hot.mode === 'hold') { held = true; startDictation(); }
  else listening ? stopDictation() : startDictation();
});
document.addEventListener('keyup', e => { if (hot.mode === 'hold' && held && (e.code === hot.code || (!e.ctrlKey && hot.ctrl) || (!e.altKey && hot.alt) || (!e.metaKey && hot.meta))) { held = false; stopDictation(); } });
window.addEventListener('blur', () => { if (hot.mode === 'hold' && held) { held = false; stopDictation(); } });

// Translate
const toSel = $('to');
addGroup(toSel, 'World languages', world); addGroup(toSel, 'African languages', afr);
{ let t = 'en'; try { t = localStorage.getItem('yebo.to') || t; } catch {} toSel.value = t; if (!toSel.value) toSel.value = 'en';
  toSel.addEventListener('change', () => { try { localStorage.setItem('yebo.to', toSel.value); } catch {} }); }
let translating = false;
$('tr').addEventListener('click', async () => {
  const src = text.value.trim();
  if (!src) { toast('Dictate or type something first'); return; }
  if (!me) { location.hash = 'account'; toast('Sign in first'); return; }
  if (translating) return; translating = true; $('tr').disabled = true; $('tr').textContent = 'Translating…'; $('trMeta').textContent = '';
  try {
    const out = await api('/api/translate', { text: src, to: toSel.value });
    $('trText').textContent = out.text.trim(); $('trBox').classList.remove('hidden');
    $('trMeta').textContent = 'Translated into ' + ALL.get(toSel.value) + '. Machine translation can miss nuance, so check anything important.';
  } catch (e) { $('trMeta').textContent = e.message; }
  finally { translating = false; $('tr').disabled = false; $('tr').textContent = 'Translate'; }
});
$('trCopy').addEventListener('click', () => { const v = $('trText').textContent; if (!v) return; navigator.clipboard.writeText(v).then(() => toast('Copied'), () => toast('Select the text and copy it')); });

// Account (same Supabase login as the website)
function fmtMin(sec) { const m = sec / 60; return (m < 10 ? Math.round(m * 10) / 10 : Math.round(m)) + ' min'; }
function drawAcct() {
  const u = me;
  $('navAcct').textContent = u ? (u.name || u.email).split(' ')[0] : 'Sign in';
  $('authBox').classList.toggle('hidden', !!u); $('acctBox').classList.toggle('hidden', !u);
  $('aTitle').textContent = u ? 'Your account' : 'Sign in to YEBO';
  $('syncNote').textContent = u ? 'Your languages and shortcut are saved to your account, on every device.' : 'Sign in to keep your languages and shortcut on your account. For now they are saved on this device.';
  if (!listening && !working) setStatus(readyText());
  if (!u) return;
  $('hi').textContent = 'Hello, ' + (u.name || 'there'); $('aMail').textContent = u.email + (u.created_at ? ' · member since ' + fmtDate(u.created_at) : '');
  const plan = u.plan || 'free'; $('aPlan').textContent = PLAN_NAMES[plan] || 'Free';
  $('aPlanNote').textContent = plan === 'free' ? FREE_MIN + ' minutes of dictation a month.' : (u.cancelled ? 'Cancelled. Yours until ' + fmtDate(u.renews_at) + '.' : 'Unlimited dictation. Renews ' + (u.period || 'monthly') + (u.renews_at ? ' on ' + fmtDate(u.renews_at) : '') + '.');
  $('upg').textContent = plan === 'free' ? 'Upgrade on the website' : 'Manage plan on the website';
  $('upg').href = plan === 'free' ? '/#pricing' : '/#account';
  const sec = u.seconds, bar = $('aBar');
  $('aUse').textContent = fmtMin(sec);
  if (plan === 'free') {
    const pct = Math.min(100, sec / (FREE_MIN * 60) * 100); bar.style.width = pct + '%'; bar.classList.toggle('over', pct >= 100);
    $('aUseNote').textContent = sec >= FREE_MIN * 60 ? 'All ' + FREE_MIN + ' free minutes used. They reset at the start of next month.' : 'of ' + FREE_MIN + ' free minutes used. Counted while YEBO is listening.';
  } else { bar.style.width = '100%'; bar.classList.remove('over'); $('aUseNote').textContent = 'No limit on your plan.'; }
}
// After sign in: the account's settings win; if the account has none yet, keep what is on this device.
async function loadUser() {
  me = await loadMe();
  if (!me) return;
  if (me.languages?.length) { mine = me.languages.filter(c => ALL.has(c)).slice(0, MAX_MINE); try { localStorage.setItem('yebo.mine', JSON.stringify(mine)); } catch {} }
  else if (mine.length) saveMine();
  if (me.shortcut?.code) { hot = { ...DEFAULT_SHORTCUT, ...me.shortcut }; try { localStorage.setItem('yebo.hotkey', JSON.stringify(hot)); } catch {} }
  drawMine(); drawKey();
}
function showTab(up) { $('fUp').hidden = !up; $('fIn').hidden = up; $('tUp').setAttribute('aria-pressed', up); $('tIn').setAttribute('aria-pressed', !up); $('inErr').textContent = ''; $('upErr').textContent = ''; }
$('tIn').onclick = () => showTab(false); $('tUp').onclick = () => showTab(true);
const notReady = () => !supabase() && 'Accounts are not switched on yet. Please try again soon.';
$('fIn').addEventListener('submit', async e => {
  e.preventDefault();
  const email = $('iMail').value.trim().toLowerCase(), pw = $('iPw').value;
  const er = notReady() || (!email || !pw ? 'Please enter your email and password.' : '');
  $('inErr').textContent = er; if (er) return;
  const { error } = await supabase().auth.signInWithPassword({ email, password: pw });
  if (error) { $('inErr').textContent = authMessage(error); return; }
  e.target.reset(); await loadUser(); drawAcct(); checkLimit(); toast('Welcome back' + (me?.name ? ', ' + me.name : ''));
});
$('fUp').addEventListener('submit', async e => {
  e.preventDefault();
  const name = $('uName').value.trim(), email = $('uMail').value.trim().toLowerCase(), pw = $('uPw').value; let er = notReady() || '';
  if (!er) { if (!name) er = 'Please enter your name.'; else if (!mailOk(email)) er = 'Please enter a valid email address.'; else if (pw.length < 8) er = 'Your password needs at least 8 characters.'; else if (!$('uTerms').checked) er = 'Please tick the box to agree to the terms.'; }
  $('upErr').textContent = er; if (er) return;
  const { data, error } = await supabase().auth.signUp({ email, password: pw, options: { data: { name }, emailRedirectTo: location.origin + '/app' } });
  if (error) { $('upErr').textContent = authMessage(error); return; }
  e.target.reset();
  if (!data.session) { $('upOk').textContent = 'Nearly done! We sent an email to ' + email + '. Press the link in it, then sign in here.'; showTab(false); $('inErr').textContent = ''; return; }
  await loadUser(); drawAcct(); checkLimit(); toast('Welcome, ' + name + '! Your account is ready.');
});
$('out').onclick = async () => { await supabase()?.auth.signOut(); me = null; drawAcct(); checkLimit(); toast('You are signed out'); };

// Two views: dictate and account
function route() {
  const acct = location.hash === '#account';
  $('vMain').classList.toggle('hidden', acct); $('vAcct').classList.toggle('hidden', !acct);
  if (acct) { $('navAcct').setAttribute('aria-current', 'page'); $('navHome').removeAttribute('aria-current'); }
  else { $('navHome').setAttribute('aria-current', 'page'); $('navAcct').removeAttribute('aria-current'); if (capturing) endCapture('No change.'); }
  drawAcct(); window.scrollTo(0, 0);
}
addEventListener('hashchange', route);
$('copy').addEventListener('click', () => {
  const v = text.value.trim(); if (!v) { toast('Nothing to copy yet'); return; }
  navigator.clipboard.writeText(v).then(() => toast('Copied'), () => { text.select(); toast('Press Ctrl+C or ⌘C to copy'); });
});
$('clear').addEventListener('click', () => { text.value = ''; $('trBox').classList.add('hidden'); $('trText').textContent = ''; partial.textContent = ''; found.textContent = ''; meta.textContent = ''; text.focus(); });
try { const h = localStorage.getItem('yebo.hint'); if (h !== null) langSel.value = h; } catch {}
langSel.addEventListener('change', () => { try { localStorage.setItem('yebo.hint', langSel.value); } catch {} });

drawMine(); drawKey(); drawMic(); route();
setStatus('Getting ready…');
await init();
if (supabase()) {
  await loadUser();
  if (/access_token|error_description/.test(location.hash)) location.hash = '';
  supabase().auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') { me = null; drawAcct(); } });
  if (config().testMode) banner('<strong>Test mode.</strong> Payments use Paystack test keys.');
}
drawAcct(); checkLimit();
