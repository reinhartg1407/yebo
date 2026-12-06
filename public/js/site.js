// The YEBO website: home, pricing, download, accounts, checkout (Paystack), contact and feedback.
import { init, config, supabase, session, api, loadMe, saveSettings, fmtDate, money, esc, keyParts, shortcutFromEvent, isModifier, mailOk, authMessage, FREE_MIN, PLAN_NAMES, DEFAULT_SHORTCUT } from './yebo.js';
import { afr, world, ALL, MAX_MINE, CC } from './languages.js';

const $ = id => document.getElementById(id);
{ const y = new Date().getFullYear(); if (y > 2026) $('yr').textContent = '2026–' + y; }
function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 2600); }
function banner(html) { $('banner').innerHTML = html; $('banner').hidden = !html; }

// Who is signed in (null when signed out). Loaded from Supabase.
let me = null;
const refresh = async () => { me = await loadMe(); };

// Prices shown on the page, in rand. The server keeps its own copy (api/_lib/server.js) and charges from that.
// Still placeholders until pricing is decided.
const PLANS = [
  { id: 'free', name: 'Free', m: 0, y: 0, blurb: 'Try it out', items: [FREE_MIN + ' minutes of dictation a month', 'All 500+ languages', 'Mixed-language speech', 'Desktop app with hotkey'] },
  { id: 'pro', name: 'Pro', m: 79, y: 790, best: true, blurb: 'For everyday use', items: ['Unlimited dictation', 'Translate into any language', 'Custom words and names', 'Phone keyboards when they launch', 'Priority help'] },
  { id: 'team', name: 'Teams and schools', m: 59, y: 590, per: 'per person', blurb: 'From 5 people', items: ['Everything in Pro', 'One bill for everyone', 'Add and remove people', 'Invoice payment'] },
];
let yearly = false;
const rand = n => 'R ' + n.toLocaleString('en-ZA');
function renderPlans() {
  $('plans').innerHTML = PLANS.map(p => {
    const n = yearly ? p.y : p.m, per = p.m ? (yearly ? '/year' : '/month') + (p.per ? ' ' + p.per : '') : '';
    const cur = me && me.plan === p.id;
    const label = cur ? 'Your plan' : p.id === 'free' ? 'Start free' : p.id === 'team' ? 'Ask about Teams' : 'Choose ' + p.name;
    return `<div class="plan${p.best ? ' best' : ''}"><h3>${p.name}${p.best ? '<span class="tag">Most popular</span>' : ''}</h3><p class="muted">${p.blurb}</p>
  <div class="price">${n ? rand(n) : 'R 0'}<small> ${per}</small></div>
  <ul>${p.items.map(i => `<li>${i}</li>`).join('')}</ul>
  <button class="btn${p.best ? ' main' : ''}" data-plan="${p.id}" ${cur ? 'disabled' : ''}>${label}</button></div>`;
  }).join('');
}
$('pM').onclick = () => { yearly = false; $('pM').setAttribute('aria-pressed', 'true'); $('pY').setAttribute('aria-pressed', 'false'); renderPlans(); };
$('pY').onclick = () => { yearly = true; $('pY').setAttribute('aria-pressed', 'true'); $('pM').setAttribute('aria-pressed', 'false'); renderPlans(); };
let want = null;
try { want = JSON.parse(sessionStorage.getItem('yebo.want') || 'null'); } catch {}
const setWant = w => { want = w; try { w ? sessionStorage.setItem('yebo.want', JSON.stringify(w)) : sessionStorage.removeItem('yebo.want'); } catch {} };
$('plans').addEventListener('click', e => {
  const b = e.target.closest('[data-plan]'); if (!b) return; const id = b.dataset.plan;
  if (id === 'team') { $('kTopic').value = 'Business or schools'; location.hash = 'contact'; return; }
  if (id === 'free') { location.hash = me ? 'get-app' : 'signup'; return; }
  setWant({ id, yearly }); location.hash = me ? 'checkout' : 'signup'; if (!me) toast('Create an account first, then you can pay');
});

// Downloads (the desktop app is not built yet)
const OS = [
  { i: '⊞', n: 'Windows', d: 'Windows 10 and 11', f: '.exe' },
  { i: '⌘', n: 'Mac', d: 'macOS 12 or newer, Apple and Intel chips', f: '.dmg' },
  { i: 'λ', n: 'Linux', d: 'Ubuntu, Debian, Fedora', f: '.AppImage' },
  { i: '☏', n: 'Android and iPhone', d: 'A keyboard with a YEBO dictate key', f: 'Coming after the desktop app', soon: true }];
function renderDl() {
  const html = OS.map(o => `<div class="card"><div class="os" aria-hidden="true">${o.i}</div><h3>${o.n}</h3><p class="muted" style="margin:0">${o.d}</p><p class="muted" style="margin:0;font-size:14px">${o.f}</p>
  <button class="btn${o.soon ? '' : ' main'}" data-os="${o.n}">${o.soon ? (me && me.notify_mobile ? 'We will tell you' : 'Tell me when it is out') : me ? 'Download for ' + o.n : 'Create account to download'}</button></div>`).join('');
  $('dl').innerHTML = html; $('dl2').innerHTML = html;
  $('dlIntro').textContent = me ? 'You are signed in as ' + (me.name || me.email) + '. Pick your computer below.' : 'Create a free account to download. Your account keeps your plan and settings on every device.';
}
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-os]'); if (!b) return; const os = b.dataset.os;
  if (os.startsWith('Android')) {
    if (!me) { location.hash = 'signup'; toast('Create an account and we will let you know'); return; }
    try { await saveSettings(me.id, { notify_mobile: true }); me.notify_mobile = true; renderDl(); toast('We will email ' + me.email + ' when it is out'); } catch { toast('Could not save. Please try again.'); }
    return;
  }
  if (!me) { location.hash = 'signup'; return; }
  toast('The ' + os + ' app is not ready yet. Use YEBO in your browser for now.');
});

const STEPS = [['Install', 'Open the downloaded file and follow the steps.'], ['Sign in', 'Use the same email and password as this website.'], ['Press your shortcut', 'Press Ctrl+Shift+Space in any app and speak. You can pick other keys, or hold to talk, in your account.'], ['Done', 'Press it again and your words appear where your cursor is, in the right script.']];
$('steps').innerHTML = STEPS.map((s, i) => `<div class="card"><p class="count" style="font-size:28px;margin:0">${i + 1}</p><h3 style="margin-top:8px">${s[0]}</h3><p class="muted">${s[1]}</p></div>`).join('');

// Accounts (Supabase)
const notReady = () => !supabase() && 'Accounts are not switched on yet. Please try again soon.';
$('fUp').addEventListener('submit', async e => {
  e.preventDefault();
  const name = $('uName').value.trim(), email = $('uMail').value.trim().toLowerCase(), pw = $('uPw').value;
  let er = notReady() || '';
  if (!er) { if (!name) er = 'Please enter your name.'; else if (!mailOk(email)) er = 'Please enter a valid email address.'; else if (pw.length < 8) er = 'Your password needs at least 8 characters.'; else if (!$('uTerms').checked) er = 'Please tick the box to agree to the terms.'; }
  $('upErr').textContent = er; if (er) return;
  const btn = e.target.querySelector('[type=submit]'); btn.disabled = true;
  const { data, error } = await supabase().auth.signUp({ email, password: pw, options: { data: { name }, emailRedirectTo: location.origin + '/' } });
  btn.disabled = false;
  if (error) { $('upErr').textContent = authMessage(error); return; }
  e.target.reset();
  if (!data.session) { // email confirmation is switched on
    $('upOk').hidden = false; $('upOk').textContent = 'Nearly done, ' + name + '! We sent an email to ' + email + '. Press the link in it to switch on your account, then sign in.';
    return;
  }
  await refresh(); toast('Welcome, ' + name + '! Your account is ready.'); location.hash = want ? 'checkout' : 'account'; route();
});
$('fIn').addEventListener('submit', async e => {
  e.preventDefault();
  const email = $('iMail').value.trim().toLowerCase(), pw = $('iPw').value;
  let er = notReady() || (!email || !pw ? 'Please enter your email and password.' : '');
  $('inErr').textContent = er; if (er) return;
  const { error } = await supabase().auth.signInWithPassword({ email, password: pw });
  if (error) { $('inErr').textContent = authMessage(error); return; }
  $('inErr').textContent = ''; e.target.reset(); await refresh(); location.hash = want ? 'checkout' : 'account'; route();
});
$('forgot').addEventListener('click', async e => {
  e.preventDefault();
  const email = $('iMail').value.trim().toLowerCase();
  if (!mailOk(email)) { $('inErr').textContent = 'Type your email above first, then press Forgot your password.'; return; }
  if (notReady()) { $('inErr').textContent = notReady(); return; }
  const { error } = await supabase().auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/' });
  $('inErr').textContent = error ? authMessage(error) : '';
  if (!error) $('inOk').innerHTML = '<p class="ok">If there is an account for ' + esc(email) + ', we sent it a link to choose a new password.</p>';
});
$('fReset').addEventListener('submit', async e => {
  e.preventDefault();
  const pw = $('rPw').value;
  if (pw.length < 8) { $('rErr').textContent = 'Your password needs at least 8 characters.'; return; }
  const { error } = await supabase().auth.updateUser({ password: pw });
  if (error) { $('rErr').textContent = authMessage(error); return; }
  e.target.reset(); toast('Your new password is saved'); await refresh(); location.hash = 'account'; route();
});
$('out').onclick = async () => { await supabase()?.auth.signOut(); me = null; setWant(null); toast('You are signed out'); location.hash = 'home'; route(); };
let delArmed = false;
$('del').onclick = async () => {
  if (!delArmed) { delArmed = true; $('del').textContent = 'Press again to delete for good'; setTimeout(() => { delArmed = false; $('del').textContent = 'Delete account'; }, 4000); return; }
  try { await api('/api/account/delete'); await supabase().auth.signOut(); me = null; toast('Your account was deleted'); location.hash = 'home'; route(); }
  catch (err) { toast(err.message); }
};

// Checkout: the server asks Paystack for a secure payment page, then we go there.
function setupCheckout() {
  const w = want || { id: 'pro', yearly: false }; setWant(w);
  const p = PLANS.find(x => x.id === w.id), amt = w.yearly ? p.y : p.m;
  $('coPlan').textContent = p.name; $('coLine').textContent = p.name + ', ' + (w.yearly ? 'yearly' : 'monthly'); $('coAmt').textContent = rand(amt); $('payBtn').textContent = 'Pay ' + rand(amt) + ' with Paystack'; $('payErr').textContent = '';
  $('coTest').hidden = !config().testMode;
}
$('payBtn').addEventListener('click', async () => {
  const btn = $('payBtn'); btn.disabled = true; btn.textContent = 'Opening Paystack…'; $('payErr').textContent = '';
  try { const { url } = await api('/api/pay/start', { plan: want.id, period: want.yearly ? 'yearly' : 'monthly' }); location.href = url; }
  catch (err) { $('payErr').textContent = err.message; btn.disabled = false; setupCheckout(); }
});
// Back from Paystack: check the payment, then show the account.
async function finishPayment() {
  const q = new URLSearchParams(location.search), ref = q.get('reference') || q.get('trxref');
  if (!q.has('paid') || !ref) return;
  history.replaceState(null, '', location.pathname + '#account');
  try { const out = await api('/api/pay/verify', { reference: ref }); setWant(null); await refresh(); toast(out.ok ? 'Payment done. You are on ' + PLAN_NAMES[me?.plan] + ' now.' : 'The payment did not go through. Nothing was charged.'); }
  catch (err) { toast(err.message); }
}

// Account page
function renderAccount() {
  if (!me) return;
  $('hi').textContent = 'Hello, ' + (me.name || 'there'); $('aName').textContent = me.name; $('aMail').textContent = me.email;
  $('aPlan').textContent = PLAN_NAMES[me.plan] || 'Free';
  $('aPlanNote').textContent = me.plan === 'free' ? FREE_MIN + ' minutes a month. Member since ' + fmtDate(me.created_at) + '.' : (me.cancelled ? 'Cancelled. You keep ' + PLAN_NAMES[me.plan] + ' until ' + fmtDate(me.renews_at) + '.' : 'Renews ' + (me.period || 'monthly') + ' on ' + fmtDate(me.renews_at) + '.');
  $('aPlanBtns').innerHTML = me.plan === 'free' ? '<a class="btn main" href="#pricing">Upgrade</a>' : (me.cancelled ? '<button class="btn main" id="resume">Keep my plan</button>' : '<a class="btn" href="#pricing">Change plan</a><button class="btn" id="cancel">Cancel plan</button>');
  const min = me.seconds / 60;
  $('aUse').textContent = (min < 10 ? Math.round(min * 10) / 10 : Math.round(min)) + ' min';
  $('aUseNote').textContent = me.plan === 'free' ? 'Of ' + FREE_MIN + ' free minutes this month.' : 'No limit on your plan.';
  $('pays').innerHTML = me.payments.length ? `<table><thead><tr><th>Date</th><th>What</th><th>Reference</th><th style="text-align:right">Amount</th></tr></thead><tbody>${me.payments.map(x => `<tr><td>${esc(fmtDate(x.paid_at))}</td><td>${esc(x.description)}</td><td>${esc(x.reference)}</td><td class="n">${esc(money(x.amount_cents))}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No payments yet. You are on the free plan.</p>';
}
document.addEventListener('click', async e => {
  if (!me || (e.target.id !== 'cancel' && e.target.id !== 'resume')) return;
  const resume = e.target.id === 'resume'; e.target.disabled = true;
  try { await api('/api/pay/cancel', { resume }); await refresh(); renderAccount(); toast(resume ? 'Great, your plan carries on' : 'Plan cancelled. Nothing more will be charged.'); }
  catch (err) { toast(err.message); e.target.disabled = false; }
});

// My languages (saved on the account as language codes, shared with the app)
const byName = new Map([...ALL].map(([c, n]) => [n.toLowerCase(), c]));
$('langList').innerHTML = [...ALL.values()].map(n => `<option value="${esc(n)}">`).join('');
const nameOf = c => ALL.get(c) || c;
async function saveLangs(L, msg) {
  try { await saveSettings(me.id, { languages: L }); me.languages = L; renderLangs(); if (msg) toast(msg); }
  catch { toast('Could not save. Please try again.'); }
}
function renderLangs() {
  if (!me) return; const L = me.languages || [];
  $('myLangs').innerHTML = L.length ? L.map((c, i) => `<li><span class="num">${i + 1}</span><span class="nm">${esc(nameOf(c))}</span>${i ? `<button class="btn sm" data-up="${i}" aria-label="Move ${esc(nameOf(c))} up">↑ Up</button>` : '<span class="muted" style="font-size:13px;font-weight:500">Most used</span>'}<button class="btn sm" data-rm="${i}" aria-label="Remove ${esc(nameOf(c))}">Remove</button></li>`).join('') : '<li style="background:none;padding:0;font-weight:400" class="muted">No languages yet. YEBO will listen for every language equally until you add some.</li>';
  const sug = ['zu', 'en', 'af', 'xh', 'st', 'sw', 'yo', 'hi', 'ar', 'fr'].filter(x => ALL.has(x) && !L.includes(x)).slice(0, 6);
  $('lSug').innerHTML = L.length >= MAX_MINE ? '<span class="muted">You have picked 5. Remove one to add another.</span>' : sug.map(x => `<button type="button" data-add="${x}">+ ${esc(nameOf(x))}</button>`).join('');
}
function addLang(v) {
  if (!me) return; const L = [...(me.languages || [])];
  const t = v.trim().toLowerCase();
  const c = ALL.has(v) ? v : byName.get(t) || [...ALL].find(([, n]) => n.toLowerCase().includes(t))?.[0];
  let er = '';
  if (!t) er = 'Type a language first.'; else if (!c) er = 'We do not know that language yet. Try another spelling, or tell us on the Feedback page.'; else if (L.includes(c)) er = nameOf(c) + ' is already on your list.'; else if (L.length >= MAX_MINE) er = 'You can pick up to 5. Remove one first.';
  $('lErr').textContent = er; if (er) return false;
  L.push(c); saveLangs(L, nameOf(c) + ' added'); return true;
}
$('fLang').addEventListener('submit', e => { e.preventDefault(); if (addLang($('lIn').value)) $('lIn').value = ''; });
$('v-account').addEventListener('click', e => {
  if (!me) return; const t = e.target.closest('[data-up],[data-rm],[data-add]'); if (!t) return; const L = [...(me.languages || [])];
  if (t.dataset.add) { addLang(t.dataset.add); return; }
  let msg = '';
  if (t.dataset.rm !== undefined) { const [x] = L.splice(+t.dataset.rm, 1); msg = nameOf(x) + ' removed'; }
  else { const i = +t.dataset.up; [L[i - 1], L[i]] = [L[i], L[i - 1]]; }
  $('lErr').textContent = ''; saveLangs(L, msg);
});

// Dictation shortcut (saved on the account, shared with the app)
const sc = () => ({ ...DEFAULT_SHORTCUT, ...(me?.shortcut || {}) });
const same = (a, b) => keyParts(a).join('+') === keyParts(b).join('+');
async function saveSc(s, msg) {
  try { await saveSettings(me.id, { shortcut: s }); me.shortcut = s; renderSc(); toast(msg); }
  catch { toast('Could not save. Please try again.'); }
}
function renderSc() {
  if (!me) return; const c = sc();
  $('scKeys').innerHTML = keyParts(c).map(k => `<kbd>${esc(k)}</kbd>`).join('<span>+</span>') + (same(c, DEFAULT_SHORTCUT) ? ' <span class="muted" style="font-size:14px;margin-left:6px">default</span>' : '');
  for (const r of document.querySelectorAll('[name=scMode]')) r.checked = r.value === c.mode;
}
let capturing = false;
$('scChange').onclick = () => { capturing = true; $('scBox').hidden = false; $('scErr').textContent = ''; $('scChange').textContent = 'Listening for keys…'; };
$('scReset').onclick = () => { if (me) saveSc({ ...DEFAULT_SHORTCUT, mode: sc().mode }, 'Shortcut set back to Ctrl + Shift + Space'); };
function stopCap() { capturing = false; $('scBox').hidden = true; $('scChange').textContent = 'Change shortcut'; }
addEventListener('keydown', e => {
  if (!capturing) return; e.preventDefault();
  if (e.key === 'Escape') { stopCap(); return; }
  if (isModifier(e)) return;
  const r = shortcutFromEvent(e);
  $('scErr').textContent = r.error || ''; if (r.error) return;
  stopCap(); saveSc({ ...r.hot, mode: sc().mode }, 'Shortcut saved: ' + keyParts(r.hot).join(' + '));
});
document.addEventListener('change', e => { if (e.target.name !== 'scMode' || !me) return; saveSc({ ...sc(), mode: e.target.value }, e.target.value === 'hold' ? 'Hold to talk is on' : 'Press to start and stop is on'); });

// Contact (saved in Supabase, read by the team in the dashboard)
$('fCon').addEventListener('submit', async e => {
  e.preventDefault();
  const n = $('kName').value.trim(), m = $('kMail').value.trim(), t = $('kMsg').value.trim(); let er = notReady() || '';
  if (!er) { if (!n) er = 'Please enter your name.'; else if (!mailOk(m)) er = 'Please enter a valid email so we can reply.'; else if (t.length < 5) er = 'Please write a short message.'; }
  $('kErr').textContent = er; if (er) return;
  const { error } = await supabase().from('messages').insert({ name: n, email: m, topic: $('kTopic').value, message: t });
  if (error) { $('kErr').textContent = 'Your message did not send. Please try again.'; return; }
  e.target.reset();
  $('kOk').innerHTML = '<p class="ok">Thank you, ' + esc(n) + '. We got your message and will reply by email.</p>';
});

// Feedback
let rating = 0;
$('stars').innerHTML = [1, 2, 3, 4, 5].map(i => `<button type="button" role="radio" aria-checked="false" aria-label="${i} out of 5" data-r="${i}">★</button>`).join('');
$('stars').addEventListener('click', e => {
  const b = e.target.closest('[data-r]'); if (!b) return; rating = +b.dataset.r;
  for (const s of $('stars').children) { const on = +s.dataset.r <= rating; s.classList.toggle('on', on); s.setAttribute('aria-checked', +s.dataset.r === rating); }
});
let sent = [];
function renderFb() {
  $('fList').innerHTML = sent.length ? '<h2 style="margin-top:36px;font-size:22px">Feedback you sent</h2><div class="list">' + sent.map(f => `<div class="card"><div class="row"><strong>${esc(f.kind)}${f.language ? ' · ' + esc(f.language) : ''}</strong><span class="muted" style="white-space:nowrap">${'★'.repeat(f.rating)}${'☆'.repeat(5 - f.rating)} · ${esc(fmtDate(f.created_at))}</span></div><p style="white-space:pre-wrap">${esc(f.message)}</p></div>`).join('') + '</div>' : '';
}
async function loadFb() {
  if (!me) { sent = []; return renderFb(); }
  const { data } = await supabase().from('feedback').select('*').eq('user_id', me.id).order('created_at', { ascending: false }).limit(20);
  sent = data || []; renderFb();
}
$('fFb').addEventListener('submit', async e => {
  e.preventDefault();
  const t = $('fMsg').value.trim(); let er = notReady() || '';
  if (!er) { if (!rating) er = 'Please pick how happy you are, from 1 to 5 stars.'; else if (t.length < 3) er = 'Please write a few words.'; }
  $('fErr').textContent = er; if (er) return;
  const row = { rating, kind: $('fType').value, language: $('fbLang').value.trim(), message: t };
  const { error } = await supabase().from('feedback').insert(row);
  if (error) { $('fErr').textContent = 'Your feedback did not send. Please try again.'; return; }
  e.target.reset(); rating = 0; for (const s of $('stars').children) { s.classList.remove('on'); s.setAttribute('aria-checked', 'false'); }
  sent.unshift({ ...row, created_at: new Date().toISOString() }); renderFb(); toast('Thank you! We read every message.');
});

// Home content
const FEAT=[
 ['<path d="M3 12h4l3-8 4 16 3-8h4"/>','Any language','Speak in any of 500+ languages. It hears which one, so you never have to pick.'],
 ['<path d="M4 6h10M4 12h16M4 18h8"/><circle cx="18" cy="6" r="2"/>','Mix languages freely','Switch between isiZulu and English, or Hindi and English, in one sentence. Each part is written correctly.'],
 ['<path d="M4 7V5h16v2M9 19h6M12 5v14"/>','The right script','Amharic in Ge\'ez, Arabic right to left, Yorùbá with tone marks, Hindi in Devanagari.'],
 ['<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8"/>','Types anywhere','Email, Word, WhatsApp on your computer, any app. Press your shortcut and talk. You choose the keys.'],
 ['<path d="M12 21s-7-4.5-7-10a7 7 0 0 1 14 0c0 5.5-7 10-7 10z"/><circle cx="12" cy="11" r="2.5"/>','Learns your languages','Pick up to 5 languages you speak most. YEBO listens for those first, so it is quicker and more accurate for you.'],
 ['<path d="M4 5h8M8 3v2M5 11c2 4 5 6 8 7M11 5c-1 5-4 9-7 11"/><path d="M13 21l4-10 4 10M14.5 18h5"/>','Translate after','Turn what you said into another language with one click, in that language\'s script.']];
$('features').innerHTML=FEAT.map(f=>`<div class="card"><div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${f[0]}</svg></div><h3>${f[1]}</h3><p class="muted">${f[2]}</p></div>`).join('');

let names=null;try{names=new Intl.DisplayNames(['en'],{type:'region'})}catch(e){}
const flagOf=c=>String.fromCodePoint(...[...c].map(ch=>0x1F1E6+ch.charCodeAt(0)-65));
$('flags').innerHTML=CC.map(c=>({c,n:names?names.of(c):c})).sort((a,b)=>a.n.localeCompare(b.n)).map(f=>`<span title="${esc(f.n)}" aria-label="${esc(f.n)}">${flagOf(f.c)}</span>`).join('');
$('nFlags').textContent=CC.length;

// Typing demo
const LINES=[
 ['Sawubona Thandi! I\'ll see you at three, ngiyabonga kakhulu.','isiZulu + English'],
 ['ሰላም ነው? ነገ ቡና እንጠጣ።','Amharic'],
 ['Habari yako? Tutaonana kesho asubuhi.','Kiswahili'],
 ['नमस्ते! कल मिलते हैं, ठीक है?','Hindi'],
 ['Ẹ káàrọ̀! Ṣé dáadáa ni?','Yorùbá'],
 ['مرحبا! أراك غدا إن شاء الله.','Arabic']];
const typed=$('typed'),heard=$('heard');
const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
let li=0;
function play(){const [txt,lang]=LINES[li];heard.textContent='Listening · '+lang;typed.dir=/[؀-ۿ]/.test(txt)?'rtl':'auto';
 const ch=[...txt];if(still){typed.textContent=txt;li=(li+1)%LINES.length;setTimeout(play,3500);return}
 let i=0;typed.textContent='';
 const step=()=>{i++;typed.textContent=ch.slice(0,i).join('');if(i<ch.length)setTimeout(step,45);else{li=(li+1)%LINES.length;setTimeout(play,2200)}};step();}
play();


// Simple page routing
const VIEWS = ['home', 'pricing', 'get-app', 'signup', 'signin', 'reset', 'checkout', 'account', 'contact', 'feedback'];
function route() {
  let v = location.hash.slice(1) || 'home'; if (!VIEWS.includes(v)) v = 'home';
  if ((v === 'account' || v === 'checkout' || v === 'reset') && !me) v = 'signin';
  if ((v === 'signin' || v === 'signup') && me) v = want ? 'checkout' : 'account';
  for (const x of VIEWS) $('v-' + x).classList.toggle('on', x === v);
  for (const a of document.querySelectorAll('.links a')) { const h = a.getAttribute('href').slice(1); if (h === v || (a.id === 'navAcct' && ['account', 'signin', 'signup'].includes(v))) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  $('navAcct').textContent = me ? 'My account' : 'Sign in'; $('navAcct').href = me ? '#account' : '#signin';
  if (me && !$('kName').value) { $('kName').value = me.name; $('kMail').value = me.email; }
  renderPlans(); renderDl();
  if (v === 'checkout') setupCheckout(); if (v === 'account') { renderAccount(); renderLangs(); renderSc(); } else if (capturing) stopCap();
  if (v === 'feedback') loadFb();
  window.scrollTo(0, 0);
}
addEventListener('hashchange', route);

// Start: connect to Supabase (this also finishes email links), then show the page.
const recovering = /type=recovery/.test(location.hash);
route();
await init();
if (!supabase()) banner('<strong>Almost ready.</strong> Accounts and payments are not switched on yet.');
else {
  supabase().auth.onAuthStateChange((event) => { if (event === 'PASSWORD_RECOVERY') setTimeout(() => { location.hash = 'reset'; }, 0); });
  await refresh();
  await finishPayment();
  if (recovering && me) location.hash = 'reset';
  else if (/access_token|error_description/.test(location.hash)) location.hash = me ? 'account' : 'signin';
  if (config().testMode) banner('<strong>Test mode.</strong> Payments use Paystack test keys. No real money is taken.');
}
route();
