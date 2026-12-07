/* קשר – אפליקציה
   ------------------------------------------------------------------
   זרימה: פתיחה ← פרופיל בסיסי ← אימות ← 7 שאלות עומק ← מנוע התאמה ← התאמות שנבחרו ← שיחה משמעותית.
   עקרונות: בלי החלקות, בלי חיפוש ידני, בלי X ובלי וי. רגוע, מכבד, מבוסס כוונה.
   קבצים: config.js (הגדרות) · data.js (תוכן) · storage.js (נתונים) · engine.js (מנוע) · app.js (ממשק)
   ------------------------------------------------------------------ */
{
const C = window.KESHER_CONFIG;
const {QS, DREAMS, VALUES, LEARN_REASONS, SAMPLE, PROFILES, DETAILS, REGIONS, CITY_REGION, DISTANCES} = K;
const E = K.engine;
const MIN = C.minMatch, CORE_MIN = C.coreMin, SHOW = C.show, PACE = C.pace;
let store = null, session = null;
const cloud = () => store?.mode === 'cloud';

// ======================= מצב ועזרים =======================
const S = {user: null, answers: null, draft: null, match: {passed: [], notified: []}, learn: null, convos: {}, settings: null, notes: [], cands: [], prefs: null};
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const toast = t => { const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => el.hidden = true, 3000); };
const nowIso = () => new Date().toISOString();
const U = (m, f) => S.user && S.user.g === 'f' ? f : m;
const HE = (p, f, m) => p.g === 'f' ? f : m;
const byId = id => S.cands.find(p => p.id === id) || PROFILES.find(p => p.id === id);
const me = () => ({a: S.answers.a, dreamText: S.answers.dreamText || ''});
const match = p => E.match(me(), p, S.learn);
const clone = a => a.map(x => Array.isArray(x) ? [...x] : x);
const answerText = (i, v) => QS[i].type === 'three' ? v.map(x => VALUES[x]).join(' · ') : QS[i].o[v];
const avatar = (p, cls = '') => p.photos?.[0]
  ? `<div class="av ${cls} has-ph" aria-hidden="true"><img src="${esc(p.photos[0])}" alt=""></div>`
  : `<div class="av ${cls}" style="background:linear-gradient(150deg,hsl(${p.hue} 45% 52%),hsl(${(p.hue + 35) % 360} 40% 32%))" aria-hidden="true">${esc(p.n[0])}</div>`;
const trustTag = p => p.intentVerified ? '<span class="trust">פרופיל מאומת כוונה</span>' : '';
const daysAgo = (iso, d) => iso && (Date.now() - new Date(iso).getTime()) < d * 864e5;
async function copyText(text, okMsg) {
  try { await navigator.clipboard.writeText(text); toast(okMsg); }
  catch (e) { openModal('העתקה ידנית', `<p class="sub">ההעתקה האוטומטית לא זמינה כאן. אפשר לסמן ולהעתיק:</p><textarea class="out" readonly>${esc(text)}</textarea>`, b => { const t = b.querySelector('textarea'); t.focus(); t.select(); }); }
}
function download(name, text, type) {
  try {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type})); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); toast('הקובץ ירד. אם לא, אפשר להעתיק');
  } catch (e) { copyText(text, 'התוכן הועתק'); }
}

// ======================= אמינות (שדרוג 3) =======================
function trustOf(u, answers) {
  const steps = [
    {k: 'email', t: 'אימייל מאומת', ok: !!u?.verified},
    {k: 'intent', t: 'הצהרת כוונה רצינית', ok: !!u?.consents?.intent},
    {k: 'honesty', t: 'הצהרת כנות ואחריות', ok: !!u?.consents?.honesty},
    {k: 'quiz', t: 'שאלון עומק שלם ורציני', ok: !!answers && !E.quality.text(answers.dreamText)}
  ];
  return {steps, verified: steps.every(s => s.ok)};
}
async function refreshTrust() {
  if (!S.user) return;
  const v = trustOf(S.user, S.answers).verified;
  if (S.user.intentVerified !== v) S.user = await store.saveUser({...S.user, intentVerified: v});
}

// ======================= התאמות =======================
const pool = () => S.cands.filter(p => p.g === S.user.seek && !p.convoOnly && !S.settings.blocked.includes(p.id) && prefCheck(p).pass);

// ======================= העדפות חיפוש ופרטים אישיים =======================
const regionOf = p => p.region || CITY_REGION[p.c] || p.c;
function km(a, b) {
  const A = REGIONS[a], B = REGIONS[b]; if (!A || !B) return a === b ? 0 : 999;
  const R = 6371, t = x => x * Math.PI / 180, dLat = t(B[0] - A[0]), dLng = t(B[1] - A[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(t(A[0])) * Math.cos(t(B[0])) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}
function defaultPrefs() {
  const a = S.user?.age || 28, l = {};
  DETAILS.filter(d => d.o).forEach(d => { l[d.k] = []; });
  return {ageMin: Math.max(18, a - 6), ageMax: Math.min(99, a + 6), dist: 'all', hMin: 140, hMax: 210, lists: l,
    strict: {age: true, dist: true, height: false, eyes: false, hair: false, origin: false, status: false, kids: false, smoke: false, edu: false}};
}
// בודק מועמד מול ההעדפות: "חובה" מסנן; "העדפה" נספרת לדירוג
function prefCheck(p, pr = S.prefs) {
  if (!pr) return {pass: true, hit: 0, total: 0};
  let pass = true, hit = 0, total = 0;
  const judge = (key, ok) => { if (pr.strict[key]) { if (!ok) pass = false; } else { total++; if (ok) hit++; } };
  judge('age', p.age >= pr.ageMin && p.age <= pr.ageMax);
  if (pr.dist !== 'all') {
    const d = km(S.user.region, regionOf(p));
    judge('dist', pr.dist === 'region' ? regionOf(p) === S.user.region : d <= +pr.dist);
  }
  const d = p.d || {};
  if (pr.hMin > 140 || pr.hMax < 210) judge('height', d.height != null && d.height >= pr.hMin && d.height <= pr.hMax);
  DETAILS.filter(x => x.o).forEach(x => { const want = pr.lists[x.k] || []; if (want.length) judge(x.k, d[x.k] != null && want.includes(d[x.k])); });
  return {pass, hit, total};
}
const detailLine = p => {
  const d = p.d || {}, bits = [];
  if (d.height) bits.push((d.height / 100).toFixed(2) + ' מ׳');
  if (d.status != null) bits.push(DETAILS[4].o[d.status].replace('/ה', HE(p, 'ה', '')).replace('ה/', HE(p, 'ה', '')));
  if (d.kids === 1) bits.push('יש ילדים');
  return bits.join(' · ');
};
const optText = (k, v, g) => { const x = DETAILS.find(y => y.k === k); if (x.type === 'range') return v + ' ' + x.unit; const t = x.o[v]; return g ? t.replace('/ת', g === 'f' ? 'ת' : '').replace('/ה', g === 'f' ? 'ה' : '') : t; };
let prefDraft = null;
function drawPrefs() {
  prefDraft = JSON.parse(JSON.stringify(S.prefs || defaultPrefs()));
  paintPrefs();
}
function modeSeg(key) {
  const st = !!prefDraft.strict[key];
  return `<div class="mode" role="group" aria-label="סוג הסינון"><button data-mk="${key}" data-mv="1" aria-pressed="${st}">חובה</button><button data-mk="${key}" data-mv="0" aria-pressed="${!st}">העדפה</button></div>`;
}
function paintPrefs() {
  const pr = prefDraft, gF = S.user.seek === 'f';
  const rng = (id, min, max, v, lab) => `<label class="rl"><span>${lab} <b>${v}</b></span><input type="range" id="${id}" min="${min}" max="${max}" value="${v}"></label>`;
  $('prefsBox').innerHTML = `
    <div class="pf"><div class="pf-h"><b>גיל</b><output>${pr.ageMin}–${pr.ageMax}</output>${modeSeg('age')}</div>
      <div class="two">${rng('pAgeMin', 18, 80, pr.ageMin, 'מגיל')}${rng('pAgeMax', 18, 80, pr.ageMax, 'עד גיל')}</div></div>
    <div class="pf"><div class="pf-h"><b>מרחק</b><span class="sub">מ${esc(S.user.region)}</span>${modeSeg('dist')}</div>
      <div class="chips-row">${DISTANCES.map(x => `<button class="pchip" data-dist="${x.k}" aria-pressed="${pr.dist === x.k}">${x.t}</button>`).join('')}</div></div>
    <div class="pf"><div class="pf-h"><b>גובה</b><output>${pr.hMin > 140 || pr.hMax < 210 ? pr.hMin + '–' + pr.hMax + ' ס״מ' : 'לא משנה'}</output>${modeSeg('height')}</div>
      <div class="two">${rng('pHMin', 140, 210, pr.hMin, 'מ־')}${rng('pHMax', 140, 210, pr.hMax, 'עד')}</div></div>
    ${DETAILS.filter(x => x.o).map(x => `<div class="pf"><div class="pf-h"><b>${x.t}</b>${modeSeg(x.k)}</div>
      ${x.sensitive ? `<p class="sub">רשות. רוב האנשים לא מציגים מוצא, ולכן סינון "חובה" כאן ישאיר מעט מאוד פרופילים.</p>` : ''}
      <div class="chips-row">${x.o.map((o, i) => `<button class="pchip" data-lk="${x.k}" data-li="${i}" aria-pressed="${(pr.lists[x.k] || []).includes(i)}">${esc(o)}</button>`).join('')}</div>
      <p class="sub tiny">${(pr.lists[x.k] || []).length ? '' : 'לא נבחר: לא משנה לי'}</p></div>`).join('')}
    <button class="linkbtn" id="prefsReset">איפוס להגדרות ברירת מחדל</button>`;
  const cnt = S.cands.filter(p => p.g === S.user.seek && !p.convoOnly && !S.settings.blocked.includes(p.id) && prefCheck(p, pr).pass).length;
  $('prefsCount').textContent = cnt === 0 ? 'אין כרגע פרופילים מתאימים' : cnt === 1 ? 'פרופיל אחד מתאים' : `${cnt} פרופילים מתאימים`;
  const bindR = (id, key, other, lo) => { $(id).oninput = e => { let v = +e.target.value; if (lo && v > pr[other]) v = pr[other]; if (!lo && v < pr[other]) v = pr[other]; pr[key] = v; paintPrefs(); $(id).focus(); }; };
  bindR('pAgeMin', 'ageMin', 'ageMax', true); bindR('pAgeMax', 'ageMax', 'ageMin', false);
  bindR('pHMin', 'hMin', 'hMax', true); bindR('pHMax', 'hMax', 'hMin', false);
  $('prefsBox').querySelectorAll('[data-dist]').forEach(b => b.onclick = () => { pr.dist = b.dataset.dist; paintPrefs(); });
  $('prefsBox').querySelectorAll('[data-mk]').forEach(b => b.onclick = () => { pr.strict[b.dataset.mk] = b.dataset.mv === '1'; paintPrefs(); });
  $('prefsBox').querySelectorAll('[data-lk]').forEach(b => b.onclick = () => {
    const k = b.dataset.lk, i = +b.dataset.li, l = pr.lists[k] || (pr.lists[k] = []);
    pr.lists[k] = l.includes(i) ? l.filter(x => x !== i) : [...l, i]; paintPrefs();
  });
  $('prefsReset').onclick = () => { prefDraft = defaultPrefs(); paintPrefs(); };
}
$('prefsSave').onclick = async () => { S.prefs = prefDraft; await store.savePrefs(S.prefs); store.track('prefs_saved'); toast('ההעדפות נשמרו'); go('matches'); };
$('prefsBack').onclick = () => history.length > 1 ? history.back() : go('matches');

let detDraft = null, detailsOnboarding = false;
function drawDetails() {
  detDraft = {...(S.user.details || {})}; paintDetails();
  $('detailsSkip').hidden = !detailsOnboarding; $('detailsBack').hidden = detailsOnboarding;
  $('detailsSave').textContent = detailsOnboarding ? 'סיום ומעבר להתאמות' : 'שמירה';
}
function paintDetails() {
  const d = detDraft;
  $('detailsBox').innerHTML = `
    <div class="pf"><div class="pf-h"><b>גובה</b><output>${d.height ? d.height + ' ס״מ' : 'לא צוין'}</output></div>
      <input type="range" id="dH" min="140" max="210" value="${d.height || 170}" aria-label="גובה בסנטימטרים"></div>
    ${DETAILS.filter(x => x.o).map(x => `<div class="pf"><div class="pf-h"><b>${x.t}</b>${x.sensitive ? '<span class="sub">רשות</span>' : ''}</div>
      <div class="chips-row">${x.o.map((o, i) => `<button class="pchip" data-dk="${x.k}" data-di="${i}" aria-pressed="${d[x.k] === i}">${esc(o)}</button>`).join('')}</div>
      ${x.sensitive ? `<label class="check" style="margin-top:10px"><input type="checkbox" id="dOriginShow" ${d.originVisible ? 'checked' : ''}><span>להציג את המוצא בפרופיל שלי (אחרת הוא נשאר רק במכשיר שלך)</span></label>` : ''}</div>`).join('')}`;
  $('dH').oninput = e => { d.height = +e.target.value; paintDetails(); $('dH').focus(); };
  $('detailsBox').querySelectorAll('[data-dk]').forEach(b => b.onclick = () => { const k = b.dataset.dk, i = +b.dataset.di; d[k] = d[k] === i ? null : i; paintDetails(); });
  $('dOriginShow').onchange = e => { d.originVisible = e.target.checked; };
}
$('detailsSave').onclick = async () => {
  S.user = await store.saveUser({...S.user, details: {...detDraft}}); store.track('details_saved');
  if (detailsOnboarding) { detailsOnboarding = false; runEngine('ההתאמות שלך מוכנות'); return; }
  toast('הפרטים נשמרו'); history.length > 1 ? history.back() : go('vision');
};
$('detailsSkip').onclick = () => { detailsOnboarding = false; runEngine('ההתאמות שלך מוכנות. את הפרטים אפשר להשלים ב"החזון שלי"'); };
$('detailsBack').onclick = () => history.length > 1 ? history.back() : go('vision');
const queue = () => pool().map(p => ({p, m: match(p)}))
  .filter(x => x.m.pct >= MIN && x.m.core >= CORE_MIN && !S.match.passed.includes(x.p.id))
  .sort((a, b) => b.m.pct - a.m.pct);
const liveIds = () => Object.keys(S.convos).filter(id => !S.settings.blocked.includes(id) && byId(id))
  .sort((a, b) => (S.convos[b].msgs.at(-1)?.at || '').localeCompare(S.convos[a].msgs.at(-1)?.at || ''));
const activeConvo = () => liveIds().find(id => !S.convos[id].ended);

// ======================= עדכונים שקטים (שדרוג 9) =======================
async function note(kind, text, ref) {
  if (!S.settings.notify && kind !== 'digest') return;
  S.notes.push(await store.addNotification({kind, text, ref}));
  if (location.hash === '#matches' || location.hash === '') drawUpdates();
}
async function checkNewMatches() {
  const ids = queue().map(x => x.p.id);
  if (!S.match.init) { S.match.notified = ids; S.match.init = true; await store.saveMatchState(S.match); return; } // התאמות ראשונות מוצגות ישר, בלי התראה
  const fresh = ids.filter(id => !S.match.notified.includes(id));
  for (const id of fresh) await note('match', `נמצאה התאמה חדשה מעל ${MIN}%: ${byId(id).n}`, id);
  if (fresh.length) { S.match.notified.push(...fresh); await store.saveMatchState(S.match); }
}
function digest() {
  const msgs = Object.values(S.convos).flatMap(c => c.msgs);
  return {
    matches: queue().length,
    active: liveIds().filter(id => !S.convos[id].ended).length,
    sent: msgs.filter(m => m.from === 'me' && daysAgo(m.at, 7)).length,
    got: msgs.filter(m => m.from === 'them' && daysAgo(m.at, 7)).length,
    ended: Object.values(S.convos).filter(c => c.ended && daysAgo(c.endedAt, 7)).length
  };
}
async function weeklyDigest() {
  if (!S.settings.digest || daysAgo(S.settings.lastDigest, 7)) return;
  if (S.settings.lastDigest) {
    const d = digest();
    await note('digest', `הסיכום השבועי שלך: ${d.matches} התאמות פעילות, ${d.active} שיחות פעילות, ${d.sent} הודעות שכתבת. חיבור אחד אמיתי שווה יותר מעשרה.`);
  }
  S.settings.lastDigest = nowIso(); await store.saveSettings(S.settings);
}

// ======================= הודעות רשת רגועות =======================
function showNet(msg, canRetry) { $('netMsg').textContent = msg; $('netRetry').hidden = !canRetry; $('net').hidden = false; }
window.addEventListener('kesher:net', e => showNet(e.detail.msg, e.detail.canRetry));
window.addEventListener('offline', () => showNet('אין חיבור לאינטרנט כרגע. אפשר להמשיך, והשינויים יישמרו במכשיר.', false));
window.addEventListener('online', async () => { if (cloud() && await store.syncPending()) { $('net').hidden = true; toast('החיבור חזר והכל מסונכרן'); } else $('net').hidden = true; });
$('netHide').onclick = () => { $('net').hidden = true; };
$('netRetry').onclick = async () => { $('netRetry').disabled = true; const ok = await store.syncPending(); $('netRetry').disabled = false; if (ok) { $('net').hidden = true; toast('הכל נשמר בהצלחה'); } };

// ======================= ניווט =======================
const VIEWS = ['welcome', 'signup', 'verify', 'quiz', 'matches', 'talks', 'chat', 'vision', 'admin', 'prefs', 'details', 'photos'];
let loginMode = false, chatUnsub = null, chatSubId = null;
const TABBED = ['matches', 'talks', 'vision'];
let chatId = null;
function stage() { if (!S.user) return 'new'; if (!S.user.verified) return 'verify'; if (!S.answers) return 'quiz'; if (!S.user.photos?.length && !S.user.demo) return 'photos'; return 'ready'; }
function route() {
  let [v, arg] = location.hash.slice(1).split(/-(.+)/);
  const st = stage();
  loginMode = v === 'login' && st !== 'ready';
  if (loginMode) v = 'verify';
  if (v !== 'admin' && !loginMode) {
    if (st === 'new' && !['welcome', 'signup'].includes(v)) v = v === 'verify' ? 'signup' : 'welcome';
    if (st === 'verify' && !['welcome', 'signup', 'verify'].includes(v)) v = 'verify';
    if (st === 'quiz') v = 'quiz';
    if (st === 'photos' && !['photos', 'details'].includes(v)) v = 'photos';
    if (st === 'ready') {
      if (['welcome', 'signup', 'verify'].includes(v) || !VIEWS.includes(v)) v = 'matches';
      if (v === 'chat' && !(arg && S.convos[arg] && byId(arg) && !S.settings.blocked.includes(arg))) v = 'talks';
    }
  }
  chatId = v === 'chat' ? arg : null;
  if (chatSubId && chatSubId !== chatId) { chatUnsub?.(); chatUnsub = null; chatSubId = null; } // יציאה משיחה: מפסיקים להאזין לה
  VIEWS.forEach(x => $('v-' + x).hidden = x !== v);
  const tabs = TABBED.includes(v);
  $('tabs').hidden = !tabs; $('top').hidden = !tabs;
  document.body.classList.toggle('has-tabs', tabs);
  document.querySelectorAll('[data-tab]').forEach(a => { const on = a.dataset.tab === v; a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
  ({welcome: () => {}, signup: drawSignup, verify: drawVerify, quiz: drawQ, matches: drawMatches, talks: drawTalks, chat: drawChat, vision: drawVision, admin: drawAdmin, prefs: drawPrefs, details: drawDetails, photos: drawPhotos})[v]();
  badge();
  if (v !== 'chat') window.scrollTo(0, 0);
}
window.addEventListener('hashchange', () => { route(); $('main').focus({preventScroll: true}); });
const go = v => { if (location.hash === '#' + v) route(); else location.hash = v; };
document.addEventListener('click', e => {
  const g = e.target.closest('[data-go]'); if (g) { e.preventDefault(); go(g.dataset.go); }
  const d = e.target.closest('[data-doc]'); if (d) { e.preventDefault(); openDoc(d.dataset.doc); }
  if (e.target.closest('[data-feedback]')) openFeedback();
  const f = e.target.closest('[data-focus]'); if (f) toggleFocus();
});

// ======================= חלון כללי =======================
let modalLast = null;
function openModal(title, html, mount) {
  modalLast = document.activeElement;
  $('mTitle').textContent = title; $('mBody').innerHTML = html; $('modal').hidden = false;
  if (mount) mount($('mBody'));
  setTimeout(() => ($('mBody').querySelector('[autofocus]') || $('mClose')).focus(), 30);
}
function closeModal() { $('modal').hidden = true; $('mBody').innerHTML = ''; if (modalLast && document.contains(modalLast)) modalLast.focus();
  if (legalPending) { legalPending = false; setTimeout(checkLegal, 50); } }
$('mClose').onclick = closeModal;
$('modal').onclick = e => { if (e.target === $('modal')) closeModal(); };
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('modal').hidden) closeModal();
  if (e.key === 'Tab' && !$('modal').hidden) { // מלכודת פוקוס בתוך החלון
    const f = [...$('modal').querySelectorAll('button,a,input,textarea,select')].filter(x => !x.disabled && x.offsetParent);
    if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1).focus(); }
    else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
  }
});
const DOC_TITLES = {terms: 'תנאי שימוש', privacy: 'מדיניות פרטיות', access: 'הצהרת נגישות'};
let legalPending = false;
function openDoc(k) { if ($('legalOk')) legalPending = true; openModal(DOC_TITLES[k] || '', `<div class="doc">${$('doc-' + k).innerHTML}</div>`); }
const LEGAL_V = C.legalVersion || '1';
// עדכון מהותי במסמכים: מבקשים אישור מחדש פעם אחת, ושומרים גרסה ומועד
function checkLegal() {
  const u = S.user; if (!u || u.demo || !u.consents || u.consents.v === LEGAL_V || stage() !== 'ready') return;
  openModal('עדכנו את התנאים', `<p>עדכנו את תנאי השימוש ואת מדיניות הפרטיות, והוספנו הצהרת נגישות. כדי להמשיך, אשר/י שקראת את המסמכים המעודכנים.</p>
    <p class="legal-links"><button type="button" class="lnk" data-doc="terms">תנאי שימוש</button> · <button type="button" class="lnk" data-doc="privacy">מדיניות פרטיות</button> · <button type="button" class="lnk" data-doc="access">הצהרת נגישות</button></p>
    <label class="check"><input type="checkbox" id="legalOk"><span>קראתי ואני מסכים/ה לתנאי השימוש ולמדיניות הפרטיות המעודכנים</span></label>
    <button class="btn" id="legalSave" disabled>אישור והמשך</button>`, b => {
    b.querySelector('#legalOk').onchange = e => { b.querySelector('#legalSave').disabled = !e.target.checked; };
    b.querySelector('#legalSave').onclick = async () => {
      S.user = await store.saveUser({...S.user, consents: {...S.user.consents, terms: true, at: nowIso(), v: LEGAL_V}});
      store.track('legal_reaccept', {v: LEGAL_V}); closeModal(); toast('תודה, האישור נשמר');
    };
  });
}

// ======================= פתיחה + מילוי מהיר =======================
$('start').onclick = () => go('signup');
$('quickFill').onclick = async () => {
  S.user = await store.saveUser({name: 'יהונתן', age: 28, g: 'm', seek: 'f', region: 'ירושלים והסביבה', phone: '050-0000000',
    verified: true, verifiedAt: nowIso(), consents: {intent: true, honesty: true, terms: true, sensitive: true, at: nowIso(), v: LEGAL_V}, demo: true});
  S.answers = await store.saveAnswers({a: clone(SAMPLE.a), dreamText: SAMPLE.dreamText});
  S.prefs = defaultPrefs(); await store.savePrefs(S.prefs);
  S.cands = await store.listCandidates(S.user);
  S.match = {passed: [], notified: []}; await store.saveMatchState(S.match);
  await refreshTrust(); store.track('quick_fill');
  runEngine('מילוי לדוגמה הושלם. אלה ההתאמות שנמצאו');
};

// ======================= הרשמה: שאלה אחת בכל מסך (בהשראת טינדר) =======================
// שם ← תאריך לידה ← מי אני ואת מי מחפש/ת ← אזור ← הצהרות ← חשבון ← 7 שאלות ← תמונות ← פרטים
const REG_LIST = Object.keys(REGIONS);
let ob = {i: 0, d: {}};
const OB_STEPS = 5;
function ageFrom(d, m, y) {
  const b = new Date(+y, +m - 1, +d); if (isNaN(b) || b.getDate() !== +d || +y < 1920) return null;
  const n = new Date(); let a = n.getFullYear() - b.getFullYear();
  if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--;
  return a;
}
function drawSignup() {
  const u = S.user || {};
  if (!ob.started) {
    ob = {i: 0, started: true, d: {name: u.name || '', bd: u.birth || {}, dir: u.g || null, region: u.region || null,
      c: u.consents ? {intent: true, honesty: true, terms: true, sensitive: true} : {}}};
  }
  paintOb();
}
function paintOb() {
  const d = ob.d, i = ob.i;
  $('obProg').style.width = ((i + 1) / (OB_STEPS + 3) * 100) + '%';
  $('obStep').textContent = `${i + 1} מתוך ${OB_STEPS}`;
  $('obBack').textContent = 'חזרה';
  let html = '';
  if (i === 0) html = `<h2 class="ob-q">איך קוראים לך?</h2><p class="sub">רק שם פרטי. כך יופיע בפרופיל.</p>
    <input class="ob-input" id="obName" maxlength="20" autocomplete="given-name" value="${esc(d.name)}" aria-label="שם פרטי" autofocus>
    <p class="err" id="obErr" role="alert" hidden></p>`;
  if (i === 1) html = `<h2 class="ob-q">מתי נולדת?</h2><p class="sub">בפרופיל יופיע רק הגיל, לא התאריך.</p>
    <div class="ob-bd" dir="ltr">
      <input id="bdD" inputmode="numeric" maxlength="2" placeholder="יום" value="${esc(d.bd.d || '')}" aria-label="יום">
      <input id="bdM" inputmode="numeric" maxlength="2" placeholder="חודש" value="${esc(d.bd.m || '')}" aria-label="חודש">
      <input id="bdY" inputmode="numeric" maxlength="4" placeholder="שנה" value="${esc(d.bd.y || '')}" aria-label="שנה">
    </div><p class="ob-age" id="obAge" aria-live="polite"></p><p class="err" id="obErr" role="alert" hidden></p>`;
  if (i === 2) html = `<h2 class="ob-q">ספר/י לנו עלייך</h2><p class="sub">כך נדע את מי להציג לך.</p>
    <div class="ob-opts">${[['m', 'גבר שמחפש אישה'], ['f', 'אישה שמחפשת גבר']].map(([k, t]) => `<button type="button" class="ob-opt" data-dir="${k}" aria-pressed="${d.dir === k}">${t}</button>`).join('')}</div>`;
  if (i === 3) html = `<h2 class="ob-q">איפה את/ה גר/ה?</h2><p class="sub">לחישוב מרחק. העיר המדויקת לא מוצגת.</p>
    <div class="ob-opts">${REG_LIST.map(r => `<button type="button" class="ob-opt" data-reg="${esc(r)}" aria-pressed="${d.region === r}">${r}</button>`).join('')}</div>`;
  if (i === 4) html = `<h2 class="ob-q">רגע לפני שמתחילים</h2><p class="sub">כאן כולם באים ברצינות. זה מה שהופך את קשר אמיתי לשונה.</p>
    ${[['intent', '<b>אני נכנס/ת מתוך כוונה רצינית, כנות וכבוד הדדי</b>'], ['honesty', 'כל הפרטים והתשובות שלי נכונים, ואני אחראי/ת להתנהגות שלי בשיחות'],
      ['terms', 'אני בן/בת 18 ומעלה, וקראתי ואני מסכים/ה ל<button type="button" class="lnk" data-doc="terms">תנאי השימוש</button> ול<button type="button" class="lnk" data-doc="privacy">מדיניות הפרטיות</button>'],
      ['sensitive', 'אני מסכים/ה שהתשובות שלי על אמונה ומסורת ישמשו לחישוב התאמות, ויוצגו רק למי שהותאם לי']]
      .map(([k, t]) => `<label class="check ob-check"><input type="checkbox" data-c="${k}" ${d.c[k] ? 'checked' : ''}><span>${t}</span></label>`).join('')}`;
  $('obBox').innerHTML = html;
  $('obNext').textContent = i === OB_STEPS - 1 ? (S.user?.verified ? 'שמירה' : 'המשך ליצירת חשבון') : 'המשך';
  $('obNext').hidden = i === 2 || i === 3;      // בחירה אחת = מתקדמים אוטומטית
  // events
  if (i === 0) { $('obName').oninput = e => { d.name = e.target.value.trim(); obValid(); }; setTimeout(() => $('obName').focus(), 50); }
  if (i === 1) {
    const ids = ['bdD', 'bdM', 'bdY'], lens = [2, 2, 4];
    ids.forEach((id, k) => $(id).oninput = e => {
      e.target.value = e.target.value.replace(/\D/g, '');
      d.bd = {d: $('bdD').value, m: $('bdM').value, y: $('bdY').value};
      if (e.target.value.length >= lens[k] && k < 2) $(ids[k + 1]).focus();
      obValid();
    });
    setTimeout(() => $(d.bd.d ? 'bdY' : 'bdD').focus(), 50);
  }
  $('obBox').querySelectorAll('[data-dir]').forEach(b => b.onclick = () => { d.dir = b.dataset.dir; paintOb(); setTimeout(() => { ob.i++; paintOb(); }, 220); });
  $('obBox').querySelectorAll('[data-reg]').forEach(b => b.onclick = () => { d.region = b.dataset.reg; paintOb(); setTimeout(() => { ob.i++; paintOb(); }, 220); });
  $('obBox').querySelectorAll('[data-c]').forEach(b => b.onchange = () => { d.c[b.dataset.c] = b.checked; obValid(); });
  obValid();
}
function obValid() {
  const d = ob.d, i = ob.i; let ok = false, err = '';
  if (i === 0) { err = d.name ? E.quality.name(d.name) : ''; ok = !!d.name && !err; }
  if (i === 1) {
    const {d: dd, m, y} = d.bd || {}, full = dd && m && y && String(y).length === 4;
    const a = full ? ageFrom(dd, m, y) : null;
    if (full && a === null) err = 'התאריך לא תקין';
    else if (a !== null && a < 18) err = 'השירות מיועד לבני ובנות 18 ומעלה';
    else if (a !== null && a > 99) err = 'התאריך לא תקין';
    $('obAge').textContent = a !== null && !err ? `גיל ${a}` : '';
    ok = a !== null && !err; d.age = ok ? a : null;
  }
  if (i === 2) ok = !!d.dir;
  if (i === 3) ok = !!d.region;
  if (i === 4) ok = ['intent', 'honesty', 'terms', 'sensitive'].every(k => d.c[k]);
  if ($('obErr')) { $('obErr').textContent = err; $('obErr').hidden = !err; }
  $('obNext').disabled = !ok;
  return ok;
}
$('obForm').onsubmit = async e => {
  e.preventDefault(); if (!obValid()) return;
  if (ob.i < OB_STEPS - 1) { ob.i++; paintOb(); return; }
  const d = ob.d, prev = S.user || {}, first = !S.user;
  S.user = await store.saveUser({...prev, name: d.name, age: d.age, birth: d.bd, region: d.region, g: d.dir, seek: d.dir === 'm' ? 'f' : 'm',
    verified: !!prev.verified || !!session, consents: {intent: true, honesty: true, terms: true, sensitive: true, at: nowIso(), v: LEGAL_V}});
  if (first) store.track('signup', {region: S.user.region, g: S.user.g});
  if (!S.prefs) { S.prefs = defaultPrefs(); await store.savePrefs(S.prefs); }
  S.cands = await store.listCandidates(S.user);
  ob.started = false;
  go(S.user.verified ? (S.answers ? 'matches' : 'quiz') : 'verify');
};
$('obBack').onclick = () => { if (ob.i === 0) { ob.started = false; go(S.user?.verified ? 'vision' : 'welcome'); } else { ob.i--; paintOb(); } };

// ======================= תמונות =======================
// דחיסה בדפדפן: עד 1080 פיקסלים בצד הארוך, JPEG. במצב מקומי נשמר במכשיר; בענן עולה ל-Supabase Storage.
const MAX_PHOTOS = 6;
let photoBusy = false, photoOnboarding = false;
function compressImage(file, max = 1080, q = .82) {
  return new Promise((res, rej) => {
    if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) return rej(new Error('type'));
    if (file.size > 25 * 1024 * 1024) return rej(new Error('size'));
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const r = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(b => b ? res(b) : rej(new Error('encode')), 'image/jpeg', q);
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('decode')); };
    img.src = url;
  });
}
function drawPhotos() {
  photoOnboarding = !S.user.photos?.length && stage() === 'photos';
  $('phBack').hidden = photoOnboarding;
  $('phProg').parentElement.hidden = !photoOnboarding; $('phStep').hidden = !photoOnboarding;
  $('phTitle').textContent = photoOnboarding ? 'עכשיו, תמונות' : 'התמונות שלי';
  $('phNext').textContent = photoOnboarding ? 'המשך' : 'שמירה';
  paintPhotos();
}
function paintPhotos() {
  const ph = S.user.photos || [];
  $('phGrid').innerHTML = Array.from({length: MAX_PHOTOS}, (_, i) => ph[i]
    ? `<div class="ph-slot full"><img src="${esc(ph[i])}" alt="תמונה ${i + 1}">${i === 0 ? '<span class="ph-main">ראשית</span>' : ''}
        <div class="ph-acts">${i ? `<button type="button" data-main="${i}">לראשית</button>` : ''}<button type="button" data-del="${i}">הסרה</button></div></div>`
    : `<button type="button" class="ph-slot empty" data-add aria-label="הוספת תמונה"><span>+</span>${i === ph.length ? '<small>הוספה</small>' : ''}</button>`).join('');
  $('phGrid').querySelectorAll('[data-add]').forEach(b => b.onclick = () => $('phFile').click());
  $('phGrid').querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    const i = +b.dataset.del, url = ph[i];
    S.user = await store.saveUser({...S.user, photos: ph.filter((_, k) => k !== i)}); store.removePhoto(url); paintPhotos();
  });
  $('phGrid').querySelectorAll('[data-main]').forEach(b => b.onclick = async () => {
    const i = +b.dataset.main, arr = [ph[i], ...ph.filter((_, k) => k !== i)];
    S.user = await store.saveUser({...S.user, photos: arr}); paintPhotos(); toast('התמונה הראשית עודכנה');
  });
  $('phNext').disabled = !ph.length || photoBusy;
}
$('phFile').onchange = async e => {
  const files = [...e.target.files].slice(0, MAX_PHOTOS - (S.user.photos || []).length); e.target.value = '';
  if (!files.length) return;
  photoBusy = true; $('phErr').hidden = true; $('phNext').disabled = true; $('phNext').textContent = 'מעלים…';
  for (const f of files) {
    try {
      const blob = await compressImage(f), url = await store.uploadPhoto(blob);
      if (url) S.user = await store.saveUser({...S.user, photos: [...(S.user.photos || []), url]});
    } catch (err) {
      $('phErr').textContent = err.message === 'size' ? 'התמונה גדולה מדי (עד 25MB).' : err.message === 'type' ? 'אפשר להעלות רק תמונות.' : 'לא הצלחנו לקרוא את התמונה. נסה/י תמונה אחרת, או צלם/י מחדש.';
      $('phErr').hidden = false;
    }
    paintPhotos();
  }
  photoBusy = false; $('phNext').textContent = photoOnboarding ? 'המשך' : 'שמירה'; paintPhotos();
  store.track('photos_added', {n: (S.user.photos || []).length});
};
$('phNext').onclick = async () => {
  if (!S.user.photos?.length) return;
  await refreshTrust();
  if (photoOnboarding) { detailsOnboarding = true; go('details'); }
  else { toast('התמונות נשמרו'); history.length > 1 ? history.back() : go('vision'); }
};
$('phBack').onclick = () => history.length > 1 ? history.back() : go('vision');

// ======================= חשבון, אימות וכניסה =======================
// מצב מקומי: קוד דמו במסך. מצב ענן: קוד חד-פעמי במייל, או אימייל וסיסמה (Supabase Auth).
let acct = {method: 'code', pwMode: 'up', email: ''};
const emailOk = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
function acctMsg(err, note) {
  $('acctErr').textContent = err || ''; $('acctErr').hidden = !err;
  $('acctNote').textContent = note || ''; $('acctNote').hidden = !note;
}
function drawVerify() {
  const local = !cloud();
  if (!acct.pwTouched) acct.pwMode = loginMode ? 'in' : 'up';
  $('acctStep').hidden = loginMode; $('acctTrust').hidden = loginMode;
  $('acctTitle').textContent = loginMode ? 'כניסה לחשבון' : 'יצירת חשבון';
  $('acctSub').textContent = loginMode
    ? (local ? 'במצב פיילוט מקומי החשבון נשמר במכשיר שבו נרשמת. אפשר להתחיל הרשמה חדשה, או להיכנס עם קוד במכשיר הזה.' : 'מכניסים את המייל שאיתו נרשמת, ומקבלים קוד או נכנסים עם סיסמה.')
    : 'כדי שכל מי שכאן יהיה אמיתי. כתובת המייל לא מוצגת לאף אחד.';
  $('acctTabs').hidden = local;
  if (local) acct.method = 'code';
  document.querySelectorAll('[data-am]').forEach(b => b.setAttribute('aria-pressed', b.dataset.am === acct.method));
  document.querySelectorAll('[data-pwm]').forEach(b => b.setAttribute('aria-pressed', b.dataset.pwm === acct.pwMode));
  const codeSent = !!acct.codeFor;
  $('emailForm').hidden = acct.method !== 'code' || codeSent;
  $('codeForm').hidden = acct.method !== 'code' || !codeSent;
  $('pwForm').hidden = acct.method !== 'pw';
  $('pwGo').textContent = acct.pwMode === 'up' ? 'יצירת חשבון' : 'כניסה';
  $('pPw').autocomplete = acct.pwMode === 'up' ? 'new-password' : 'current-password';
  $('acctBack').textContent = loginMode ? 'חזרה למסך הפתיחה' : 'חזרה לפרטים';
  const em = S.user?.email || acct.email;
  if (em && !$('fEmail').value) $('fEmail').value = em;
  if (em && !$('pEmail').value) $('pEmail').value = em;
}
document.querySelectorAll('[data-am]').forEach(b => b.onclick = () => { acct.method = b.dataset.am; acctMsg(); drawVerify(); });
document.querySelectorAll('[data-pwm]').forEach(b => b.onclick = () => { acct.pwMode = b.dataset.pwm; acct.pwTouched = true; acctMsg(); drawVerify(); });
$('acctBack').onclick = () => go(loginMode ? 'welcome' : 'signup');
$('changeEmail').onclick = () => { acct.codeFor = null; acctMsg(); drawVerify(); $('fEmail').focus(); };
const busy = (btn, on, text) => { btn.disabled = on; if (text) btn.textContent = text; };

$('emailForm').onsubmit = async e => {
  e.preventDefault();
  const em = $('fEmail').value.trim();
  if (!emailOk(em)) return acctMsg('כתובת המייל לא תקינה.');
  acct.email = em; await sendCode();
};
async function sendCode() {
  const btn = acct.codeFor ? $('resend') : $('emailGo'), label = btn.textContent;
  busy(btn, true, 'שולחים…'); acctMsg();
  const r = await store.sendCode(acct.email);
  busy(btn, false, label);
  if (!r.ok) return acctMsg(r.error);
  acct.codeFor = acct.email;
  $('demoCode').innerHTML = r.demoCode
    ? `<span>פיילוט: במקום מייל, זה קוד האימות שלך</span><b dir="ltr">${r.demoCode}</b>`
    : `<span>שלחנו קוד למייל</span><b class="em" dir="ltr">${esc(acct.email)}</b><span>לא הגיע? כדאי לבדוק בספאם, או לבקש קוד חדש בעוד דקה.</span>`;
  $('codeLabel').textContent = r.demoCode ? 'קוד בן 4 ספרות' : 'הקוד מהמייל (6 ספרות)';
  $('fCode').value = ''; drawVerify(); $('fCode').focus();
}
$('resend').onclick = sendCode;
$('codeForm').onsubmit = async e => {
  e.preventDefault();
  const code = $('fCode').value.trim(); if (!/^\d{4,8}$/.test(code)) return acctMsg('צריך להקליד את הקוד בספרות.');
  busy($('codeGo'), true, 'מאמתים…');
  const r = await store.verifyCode(acct.email, code);
  busy($('codeGo'), false, 'אימות והמשך');
  if (!r.ok) return acctMsg(r.error);
  acct.codeFor = null; await afterAuth();
};
$('pwForm').onsubmit = async e => {
  e.preventDefault();
  const em = $('pEmail').value.trim(), pw = $('pPw').value;
  if (!emailOk(em)) return acctMsg('כתובת המייל לא תקינה.');
  if (pw.length < 8) return acctMsg('הסיסמה צריכה לכלול לפחות 8 תווים.');
  acct.email = em; busy($('pwGo'), true, 'רגע…'); acctMsg();
  const r = acct.pwMode === 'up' ? await store.signUpPassword(em, pw) : await store.signInPassword(em, pw);
  busy($('pwGo'), false); drawVerify();
  if (!r.ok) return acctMsg(r.error);
  if (r.needsConfirm) return acctMsg('', 'שלחנו מייל אישור. אחרי הלחיצה על הקישור במייל, חזרו לכאן ובחרו "כבר יש לי חשבון".');
  $('pPw').value = ''; await afterAuth();
};
// אחרי אימות מוצלח: בהרשמה שומרים את הפרופיל בענן; בכניסה טוענים את מה שכבר שמור.
async function afterAuth() {
  session = await store.getSession();
  if (!loginMode && S.user) {
    S.user = await store.saveUser({...S.user, verified: true, verifiedAt: nowIso(), email: session?.email || acct.email});
    store.track('verified');
    const existing = cloud() ? await store.getAnswers() : null;
    if (existing && !S.answers) S.answers = existing;
  } else {
    await loadState();
    if (!S.user) { toast('נעים לראות אותך. נשלים כמה פרטים קצרים'); go('signup'); return; }
    if (!S.user.verified) S.user = await store.saveUser({...S.user, verified: true, verifiedAt: nowIso()});
  }
  S.cands = await store.listCandidates(S.user);
  await refreshTrust(); startRealtime(); setTimeout(checkLegal, 1200);
  toast(loginMode ? `ברוך/ה השב/ה, ${S.user.name}` : 'האימות הושלם'); qi = 0; editMode = null;
  if (S.answers) await checkNewMatches();
  go(S.answers ? 'matches' : 'quiz');
}

// ======================= שאלון =======================
let qi = 0, editMode = null, qT0 = 0; const qTimes = [];
const blank = () => ({a: QS.map(q => q.type === 'three' ? [] : null), dreamText: ''});
function startEdit(i) {
  S.draft = {a: clone(S.answers.a), dreamText: S.answers.dreamText || ''};
  editMode = i === undefined ? 'all' : 'one'; qi = i || 0;
  if (location.hash === '#quiz') route(); else go('quiz');
}
function drawQ() {
  if (!S.draft) S.draft = blank();
  const d = S.draft, i = qi, q = QS[i], v = d.a[i];
  qT0 = performance.now();
  $('prog').style.width = ((i + 1) / QS.length * 100) + '%';
  $('qStep').textContent = `שאלה ${i + 1} מתוך ${QS.length}${q.w === 3 ? ' · שאלת ליבה' : ''}`;
  $('qBack').textContent = editMode && (editMode === 'one' || i === 0) ? 'ביטול' : i === 0 ? 'חזרה לאימות' : 'חזרה לשאלה הקודמת';
  $('qNext').textContent = editMode === 'one' || i === QS.length - 1 ? (editMode ? 'שמירה וחישוב מחדש' : 'למצוא את ההתאמות שלי') : 'הבא';
  const picked = j => q.type === 'three' ? v.includes(j) : v === j;
  const full = q.type === 'three' && v.length >= 3;
  $('qBox').innerHTML = `<div class="q"><h3 id="qTitle">${q.t}</h3><p class="why">${q.why}</p>
    ${q.type === 'three' ? `<p class="count" aria-live="polite">נבחרו ${v.length} מתוך 3</p>` : ''}
    <div class="${q.type === 'three' ? 'pills' : 'opts'}" role="group" aria-labelledby="qTitle">${q.o.map((o, j) => `<button class="opt" data-o="${j}" aria-pressed="${picked(j)}" ${full && !picked(j) ? 'disabled' : ''}>${o}</button>`).join('')}</div>
    ${i === 0 ? `<label class="field" style="margin-top:14px"><span>החלום שלי, במילים שלי (מומלץ מאוד)</span>
      <textarea id="fDream" maxlength="200" aria-describedby="dreamErr" placeholder="למשל: שהבית שלנו יהיה מקום שאנשים יוצאים ממנו עם יותר כוח ממה שנכנסו">${esc(d.dreamText)}</textarea></label>
      <p class="err" id="dreamErr" role="alert" hidden></p>` : ''}</div>`;
  $('qBox').querySelectorAll('[data-o]').forEach(b => b.onclick = () => {
    const j = +b.dataset.o;
    d.a[i] = q.type === 'three' ? (v.includes(j) ? v.filter(x => x !== j) : [...v, j].slice(0, 3)) : j;
    store.saveDraft(d); const y = window.scrollY; drawQ(); window.scrollTo(0, y);
    $('qBox').querySelector(`[data-o="${j}"]`)?.focus();
  });
  if (i === 0) $('fDream').oninput = e => { d.dreamText = e.target.value; store.saveDraft(d); qValid(); };
  qValid();
}
function qValid() {
  const d = S.draft, q = QS[qi], cur = d.a[qi];
  let ok = q.type === 'three' ? cur.length === 3 : cur !== null;
  if (qi === 0) {
    const err = E.quality.text(d.dreamText);
    $('dreamErr').textContent = err; $('dreamErr').hidden = !err || d.dreamText.trim().length < 4;
    if (err) ok = false;
  }
  $('qNext').disabled = !ok;
}
$('qBack').onclick = () => {
  if (editMode && (editMode === 'one' || qi === 0)) { S.draft = null; editMode = null; go('vision'); return; }
  if (qi === 0) { go('verify'); return; }
  qi--; drawQ(); window.scrollTo(0, 0);
};
$('qNext').onclick = () => {
  qTimes[qi] = performance.now() - qT0;
  if (editMode !== 'one' && qi < QS.length - 1) { qi++; drawQ(); window.scrollTo(0, 0); return; }
  const fast = !editMode && qTimes.filter(Boolean).length >= QS.length && qTimes.reduce((s, x) => s + x, 0) / QS.length < 1800;
  if (fast) {
    openModal('רגע לפני שממשיכים', `<p>עברת על השאלות מהר מאוד. ההתאמות מדויקות רק כשהתשובות כנות ומדויקות.</p>
      <div class="row"><button class="btn ghost" id="reQ">לעבור שוב על התשובות</button><button class="btn" id="okQ">התשובות שלי מדויקות</button></div>`, () => {
      $('reQ').onclick = () => { closeModal(); qi = 0; qTimes.length = 0; drawQ(); };
      $('okQ').onclick = () => { closeModal(); saveQuiz(); };
    });
    return;
  }
  saveQuiz();
};
async function saveQuiz() {
  const d = S.draft, again = !!S.answers;
  S.answers = await store.saveAnswers({a: clone(d.a), dreamText: (d.dreamText || '').trim()});
  S.draft = null; editMode = null; qi = 0; qTimes.length = 0; await store.saveDraft(null);
  if (again) { S.match.passed = []; await store.saveMatchState(S.match); } else store.track('quiz_complete');
  await refreshTrust();
  if (!again && !S.user.photos?.length && !S.user.demo) { go('photos'); return; }   // תמונות אחרי 7 השאלות
  runEngine(again ? 'התשובות עודכנו וההתאמות חושבו מחדש' : 'ההתאמות שלך מוכנות');
}

// ======================= המנוע רץ =======================
function runEngine(msg) {
  const lines = ['קוראים את החלום שלך…', 'מזהים ערכים וחזון…', 'בודקים התאמה בקווי היסוד…', 'בוחרים רק את ההתאמות המדויקות…'];
  const el = $('calc'); el.hidden = false; let k = 0; $('calcLine').textContent = lines[0];
  const t = setInterval(() => { k++; if (k < lines.length) $('calcLine').textContent = lines[k]; }, 550);
  setTimeout(async () => { clearInterval(t); el.hidden = true; await checkNewMatches(); go('matches'); toast(msg); }, 2200);
}

// ======================= ההתאמות שלי =======================
const AX = E.AXES;
const axesHtml = m => `<div class="cats" role="list" aria-label="מדד עומק">${AX.map((c, i) => `<div class="cat" role="listitem"><span>${c}</span><div class="bar" aria-hidden="true"><i style="width:${m.axes[i]}%"></i></div><b>${m.axes[i]}%</b></div>`).join('')}</div>`;
let lastShown = '';
function drawUpdates() {
  const un = S.notes.filter(n => !n.read).slice(-3).reverse();
  const nudge = detailsNudge();
  $('updates').innerHTML = nudge + (un.length ? `<div class="updates" role="region" aria-label="עדכונים"><p class="lbl">עדכונים</p>
    ${un.map(n => `<button class="upd" data-ref="${esc(n.ref || '')}" data-kind="${n.kind}">${esc(n.text)}</button>`).join('')}
    <button class="linkbtn inline" id="readAll">סימון כנקרא</button></div>` : '');
  $('updates').querySelectorAll('.upd').forEach(b => b.onclick = async () => {
    if (b.dataset.kind === 'message' && S.convos[b.dataset.ref]) go('chat-' + b.dataset.ref);
    else if (b.dataset.kind === 'match') document.querySelector(`[data-card="${b.dataset.ref}"]`)?.scrollIntoView({behavior: 'smooth', block: 'start'});
    await readAll();
  });
  if ($('readAll')) $('readAll').onclick = readAll;
}
function detailsNudge() {
  if (!S.user || S.user.details?.height || S.settings?.hideNudge) return '';
  return `<div class="nudge"><div><b>השלמת פרטים אישיים</b><span class="sub">גובה, מצב משפחתי ועוד, כדי שמי שמחפש/ת יוכל/תוכל למצוא אותך.</span></div><a class="btn sm" href="#details">להשלמה</a></div>`;
}
async function readAll() { await store.markNotificationsRead(); S.notes.forEach(n => n.read = true); drawUpdates(); }
function drawMatches() {
  paintViewSwitch();
  document.querySelectorAll('[data-focus]').forEach(b => b.setAttribute('aria-checked', !!S.settings.focus));
  $('demoNote').hidden = !S.cands.some(p => p.demo);
  drawUpdates();
  if (S.settings.paused) {
    $('matchNote').textContent = 'הפרופיל שלך מושהה כרגע.';
    $('list').innerHTML = `<div class="empty"><h3>הפרופיל בהשהיה</h3><p>אחרים לא רואים אותך, ולא מחושבות התאמות חדשות. אפשר לחזור בכל רגע.</p><button class="btn" id="unpause">חזרה לפעילות</button></div>`;
    $('unpause').onclick = async () => { S.settings.paused = false; await store.saveSettings(S.settings); drawMatches(); toast('ברוך/ה השב/ה'); };
    return;
  }
  const act = activeConvo();
  if (S.settings.focus && act) {
    const p = byId(act);
    $('matchNote').textContent = '';
    $('list').innerHTML = `<div class="calm focus"><p class="lbl">היכרות ממוקדת</p><h3>עכשיו זה הזמן של ${esc(p.n)}</h3>
      <p>בחרת להתמקד בחיבור אחד בכל פעם. התאמות חדשות ממתינות בשקט, ויחזרו כשהשיחה תסתיים בכבוד או כשתכבה/י את המצב.</p>
      <a class="btn big" href="#chat-${p.id}">להמשך השיחה עם ${esc(p.n)}</a></div>`;
    return;
  }
  if (S.settings.view !== 'calm') return drawDeck();                  // מצב כרטיסים (סווייפ)
  const q = queue(), shown = q.slice(0, SHOW), more = q.length - shown.length;
  if (!shown.length) return drawNoMatch();
  const sig = shown.map(x => x.p.id).join();
  if (sig !== lastShown) {
    lastShown = sig; store.track('matches_shown', {n: shown.length, ids: shown.map(x => x.p.id)});
    shown.filter(x => !x.p.demo).forEach(({p, m}) => store.recordMatch(p.id, m, E.reasons(me(), p, m).map(r => r.replace(/<[^>]+>/g, '')))); // שמירת ההתאמה בענן
  }
  $('matchNote').textContent = `${shown.length === 1 ? 'התאמה אחת עברה' : shown.length + ' התאמות עברו'} את הסף של ${MIN}% ואת בדיקת קווי היסוד. בלי חיפוש ובלי גלילה, רק מי שכדאי באמת להכיר.`;
  $('list').innerHTML = shown.map(({p, m}) => {
    const c = S.convos[p.id], meNow = me();
    return `<article class="card" data-card="${p.id}" aria-labelledby="n-${p.id}">
    <div class="card-top">${avatar(p)}<div class="who"><b id="n-${p.id}">${esc(p.n)}, ${p.age}</b><span>${esc(p.c)}${p.job ? ' · ' + esc(p.job) : ''}</span>${trustTag(p)}</div>
      <div class="pct"><b>${m.pct}%</b><span>התאמה</span></div></div>
    <p class="explain">${esc(E.explain(meNow, p, m))}</p>
    ${axesHtml(m)}
    <h3 class="sec">החלום הכי גדול ${HE(p, 'שלה', 'שלו')}</h3>
    <p class="quote">${esc(p.dt)}</p>
    <h3 class="sec">למה נוצרה ההתאמה ביניכם</h3><ul class="whys">${E.reasons(meNow, p, m).map(r => `<li>${r}</li>`).join('')}</ul>
    <details class="life"><summary>איך ייראו החיים המשותפים שלכם</summary><p>${esc(E.sharedLife(meNow, p, S.user.g))}</p><p class="sub">תמונה שנבנתה מהתשובות של שניכם. היא נקודת פתיחה לשיחה, לא תחזית.</p></details>
    <h3 class="sec">תמצית החזון ${HE(p, 'שלה', 'שלו')}</h3><p class="vis">${esc(p.vis)}</p>
    <p class="vals">${p.a[1].map(x => `<span>${VALUES[x]}</span>`).join('')}</p>
    <div class="acts2">
      <button class="btn big" data-talk="${p.id}">${c?.ended ? 'השיחה הסתיימה בכבוד' : c ? 'להמשך השיחה' : 'התחלת שיחה משמעותית'}</button>
      <button class="btn quiet" data-pass="${p.id}">לא מדויק לי הפעם</button>
    </div></article>`;
  }).join('') + (more > 0 ? `<p class="sub center">${more === 1 ? 'התאמה נוספת ממתינה' : more + ' התאמות נוספות ממתינות'} בתור</p>` : '');
  $('list').querySelectorAll('[data-talk]').forEach(b => b.onclick = () => startTalk(b.dataset.talk));
  $('list').querySelectorAll('[data-pass]').forEach(b => b.onclick = () => passFlow(b.dataset.pass));
}
function drawNoMatch() {
  const passedAny = S.match.passed.length > 0;
  const all = pool().map(p => ({p, m: match(p)})).sort((a, b) => b.m.pct - a.m.pct);
  const best = all.find(x => !S.match.passed.includes(x.p.id)) || all[0];
  $('matchNote').textContent = '';
  if (!best) { $('list').innerHTML = `<div class="empty"><h3>אין כרגע פרופילים פעילים</h3><p>אנשים חדשים מצטרפים כל הזמן.</p></div>`; return; }
  const {p, m} = best, gs = E.gaps(me(), p, m), ok = m.pct >= MIN && m.core >= CORE_MIN;
  $('list').innerHTML = `<div class="calm">
      <h3>${passedAny && ok ? 'אין כרגע התאמות נוספות' : 'עוד לא נמצאה התאמה מדויקת'}</h3>
      <p>המערכת מחפשת דיוק אמיתי: לפחות ${MIN}% התאמה, וחיבור בקווי היסוד. עדיף לחכות להתאמה נכונה מאשר להציג עוד פרופיל. כשתימצא התאמה חדשה, יופיע כאן עדכון שקט.</p></div>
    <article class="card near"><p class="lbl">ההתאמה הקרובה ביותר כרגע</p>
      <div class="card-top">${avatar(p)}<div class="who"><b>${esc(p.n)}, ${p.age}</b><span>${esc(p.c)}</span></div>
        <div class="pct"><b>${m.pct}%</b><span>התאמה</span></div></div>
      ${axesHtml(m)}
      ${gs.length ? `<h3 class="sec">מה שונה ביניכם</h3><ul class="whys gap">${gs.map(g => `<li><b>${QS[g.i].s}:</b> אצלך ${esc(g.mine)}, ${HE(p, 'ואצלה', 'ואצלו')} ${esc(g.theirs)}
        <button class="linkbtn inline" data-editq="${g.i}">עדכון התשובה שלי</button></li>`).join('')}</ul>` : `<p class="sub">קווי היסוד קרובים, אבל הציון הכולל עדיין מתחת לסף.</p>`}</article>
    ${passedAny ? '<button class="btn ghost big" id="again">לראות שוב את מי שסימנתי "לא מדויק לי"</button>' : ''}`;
  $('list').querySelectorAll('[data-editq]').forEach(b => b.onclick = () => startEdit(+b.dataset.editq));
  if ($('again')) $('again').onclick = async () => { S.match.passed = []; await store.saveMatchState(S.match); drawMatches(); };
}

// ======================= מצב כרטיסים: סווייפ ימינה/שמאלה =======================
// המשתמש בוחר בין "כרטיסים" (בסגנון טינדר/רינגל) לבין "התאמות נבחרות" (רגוע, רק מעל הסף).
// בכרטיסים: כל הפרופילים המתאימים לכיוון ההיכרות, מסודרים מההתאמה הגבוהה לנמוכה, עם אחוז ההתאמה על כל כרטיס.
const deckQueue = () => pool().filter(p => !S.match.passed.includes(p.id) && !(S.match.liked || []).includes(p.id))
  .map(p => { const f = prefCheck(p); return {p, m: match(p), f, rank: match(p).pct + (f.total ? f.hit / f.total * 8 : 0)}; })
  .sort((a, b) => b.rank - a.rank);
let slide = 0, deckBusy = false;
function paintViewSwitch() {
  const deck = S.settings.view !== 'calm';
  document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', (b.dataset.view === 'deck') === deck));
  $('matchTitle').textContent = deck ? 'גלו התאמות' : 'התאמות שנבחרו עבורך';
  $('focusbar').hidden = deck;
  $('v-matches').classList.toggle('deckmode', deck);
}
document.querySelectorAll('[data-view]').forEach(b => b.onclick = async () => {
  S.settings.view = b.dataset.view; await store.saveSettings(S.settings); slide = 0; drawMatches();
});
const grad = p => `linear-gradient(165deg,hsl(${p.hue} 52% 58%),hsl(${(p.hue + 35) % 360} 46% 26%))`;
const silhouette = p => `<svg viewBox="0 0 200 260" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><circle cx="100" cy="100" r="46" fill="rgba(255,255,255,.26)"/><path d="M24 260c4-64 38-98 76-98s72 34 76 98z" fill="rgba(255,255,255,.2)"/><text x="100" y="118" text-anchor="middle" font-family="Rubik,sans-serif" font-weight="900" font-size="50" fill="#fff">${esc(p.n[0])}</text></svg>`;
const slideCount = p => (p.photos?.length || 1) + 2;   // תמונות (או רקע), החלום, ולמה דווקא
function cardInner(p, m, top) {
  const nPh = p.photos?.length || 0, total = slideCount(p);
  let k = top ? slide % total : 0; const meNow = me(), hi = m.pct >= MIN;
  // ממפים את מספר המסך: 0..תמונות-1 = תמונות, ואז חלום, ואז עומק
  const phase = k < Math.max(1, nPh) ? 0 : k === Math.max(1, nPh) ? 1 : 2;
  const head = `<div class="sbars" aria-hidden="true">${Array.from({length: total}, (_, i) => `<i class="${i === k ? 'on' : ''}"></i>`).join('')}</div>
    <div class="mbadge${hi ? ' hi' : ''}"><b>${m.pct}%</b><span>${hi ? 'התאמה מדויקת' : 'התאמה'}</span></div>
    ${p.demo ? '<span class="demotag">פרופיל לדוגמה</span>' : ''}
    <div class="stamp yes" aria-hidden="true">רוצה להכיר</div><div class="stamp no" aria-hidden="true">לא הפעם</div>`;
  if (phase === 0) return head + `<div class="photo" style="background:${grad(p)}">${nPh ? `<img class="phimg" src="${esc(p.photos[k])}" alt="">` : silhouette(p)}</div>
    <div class="cinfo"><h3>${esc(p.n)} <span>${p.age}</span></h3><p>${esc(p.c)}${p.job ? ' · ' + esc(p.job) : ''}</p>${detailLine(p) ? `<p class="dl">${detailLine(p)}</p>` : ''}
      ${(() => { const f = prefCheck(p); return f.total ? `<span class="prefhit">${HE(p, 'תואמת', 'תואם')} ${f.hit} מתוך ${f.total} מההעדפות שלך</span>` : ''; })()}
      ${p.intentVerified ? '<span class="trust light">פרופיל מאומת כוונה</span>' : ''}
      <div class="ctags"><span>${esc(QS[2].o[p.a[2]].split(':')[0])}</span>${p.a[1].map(x => `<span>${VALUES[x]}</span>`).join('')}</div></div>`;
  if (phase === 1) return head + `<div class="photo dream" style="background:${grad(p)}"><p class="dlbl">החלום הכי גדול ${HE(p, 'שלה', 'שלו')}</p><p class="dq">״${esc(p.dt)}״</p></div>
    <div class="cinfo"><h3>${esc(p.n)} <span>${p.age}</span></h3><p>${esc(p.vis)}</p></div>`;
  return head + `<div class="depth"><h3>למה ${esc(p.n)}?</h3><p class="explain">${esc(E.explain(meNow, p, m))}</p>${axesHtml(m)}
    <ul class="whys">${E.reasons(meNow, p, m).map(r => `<li>${r}</li>`).join('')}</ul>
    <details class="life"><summary>איך ייראו החיים המשותפים שלכם</summary><p>${esc(E.sharedLife(meNow, p, S.user.g))}</p></details>
    ${p.d ? `<h3 class="sec">פרטים</h3><dl class="dets">${DETAILS.filter(x => p.d[x.k] != null).map(x => `<div><dt>${x.t}</dt><dd>${esc(optText(x.k, p.d[x.k], p.g))}</dd></div>`).join('')}</dl>` : ''}</div>`;
}
const ICON = {
  no: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>',
  yes: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.7-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.5-7.5 10.2-7.5 10.2z" fill="currentColor"/></svg>',
  info: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 11v6M12 7.5v.5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
  undo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5L4 9l4 4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 9h10a6 6 0 0 1 0 12h-3" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>'
};
function drawDeck() {
  const q = deckQueue();
  $('demoNote').hidden = true;
  if (!q.length) {
    $('matchNote').textContent = '';
    $('list').innerHTML = `<div class="empty"><h3>ראית את כל הפרופילים</h3><p>אנשים חדשים מצטרפים כל הזמן. בינתיים אפשר לחזור למי שדילגת עליו, או לעבור להתאמות הנבחרות.</p>
      <div class="row"><button class="btn" id="deckReset">לראות שוב את מי שדילגתי</button><button class="btn ghost" id="toCalm">להתאמות הנבחרות</button></div></div>`;
    $('deckReset').onclick = async () => { S.match.passed = []; await store.saveMatchState(S.match); drawDeck(); };
    $('toCalm').onclick = () => document.querySelector('[data-view="calm"]').click();
    return;
  }
  $('matchNote').textContent = `${q.length} פרופילים, מההתאמה הגבוהה לנמוכה · ימינה: רוצה להכיר · שמאלה: לא הפעם · הקשה: עוד`;
  const two = q.slice(0, 2).reverse();
  $('list').innerHTML = `<div class="deck" id="deck" aria-live="polite">${two.map((x, i) => `<div class="scard${i === two.length - 1 ? ' top' : ''}" data-id="${x.p.id}" ${i === two.length - 1 ? `tabindex="0" aria-label="${esc(x.p.n)}, ${x.p.age}, ${x.m.pct}% התאמה. הקשה מציגה עוד"` : 'aria-hidden="true"'}>${cardInner(x.p, x.m, i === two.length - 1)}</div>`).join('')}</div>
    <div class="dacts">
      <button class="dbtn undo" id="dUndo" aria-label="החזרת הכרטיס הקודם" ${deckDecide.lastPass ? '' : 'hidden'}>${ICON.undo}</button>
      <button class="dbtn no" id="dNo" aria-label="לא הפעם">${ICON.no}</button>
      <button class="dbtn info" id="dInfo" aria-label="עוד על ${esc(q[0].p.n)}">${ICON.info}</button>
      <button class="dbtn yes" id="dYes" aria-label="רוצה להכיר">${ICON.yes}</button>
    </div>
    <div id="whyBar"></div>`;
  fitDeck(); requestAnimationFrame(fitDeck);
  const top = document.querySelector('.scard.top'), cur = q[0];
  if (drawDeck.lastTop !== cur.p.id) {
    drawDeck.lastTop = cur.p.id; store.track('matches_shown', {n: 1, ids: [cur.p.id], mode: 'deck'});
    if (!cur.p.demo) store.recordMatch(cur.p.id, cur.m, E.reasons(me(), cur.p, cur.m).map(r => r.replace(/<[^>]+>/g, '')));
  }
  bindCard(top, cur);
  $('dNo').onclick = () => deckDecide(false);
  $('dUndo').onclick = async () => {
    const id = deckDecide.lastPass; if (!id) return;
    S.match.passed = S.match.passed.filter(x => x !== id); deckDecide.lastPass = null;
    await store.saveMatchState(S.match); slide = 0; drawDeck(); toast('הכרטיס חזר');
  };
  $('dYes').onclick = () => deckDecide(true);
  $('dInfo').onclick = () => { const t = slideCount(cur.p); slide = slide === t - 1 ? 0 : t - 1; repaintTop(); };
}
// גובה הכרטיס לפי המקום הפנוי במסך, כך שכפתורי הפעולה תמיד גלויים מעל התפריט התחתון
function fitDeck() {
  const d = $('deck'); if (!d) return;
  const acts = document.querySelector('.dacts'), tabs = $('tabs');
  const free = window.innerHeight - (d.getBoundingClientRect().top + window.scrollY) - (acts?.offsetHeight || 84) - (tabs && !tabs.hidden ? tabs.offsetHeight : 0) - 12;
  d.style.height = Math.max(280, Math.min(600, free)) + 'px';
}
window.addEventListener('resize', () => { if (location.hash === '#matches') fitDeck(); });
function repaintTop() { const x = deckQueue()[0], el = document.querySelector('.scard.top'); if (x && el) el.innerHTML = cardInner(x.p, x.m, true); }
function bindCard(el, x) {
  let x0 = 0, y0 = 0, dx = 0, down = false, moved = false;
  el.addEventListener('pointerdown', e => {
    if (e.target.closest('summary,details')) return;
    down = true; moved = false; x0 = e.clientX; y0 = e.clientY; dx = 0; el.setPointerCapture(e.pointerId); el.classList.add('drag');
  });
  el.addEventListener('pointermove', e => {
    if (!down) return;
    dx = e.clientX - x0; const dy = e.clientY - y0;
    if (Math.abs(dx) > 8) moved = true;
    el.style.transform = `translate(${dx}px,${dy * .15}px) rotate(${dx / 20}deg)`;
    el.querySelector('.stamp.yes').style.opacity = Math.max(0, Math.min(1, dx / 110));
    el.querySelector('.stamp.no').style.opacity = Math.max(0, Math.min(1, -dx / 110));
  });
  const end = () => {
    if (!down) return; down = false; el.classList.remove('drag');
    if (dx > 110) deckDecide(true); else if (dx < -110) deckDecide(false);
    else { el.style.transform = ''; el.querySelectorAll('.stamp').forEach(s0 => s0.style.opacity = 0); if (!moved) { slide = (slide + 1) % slideCount(x.p); repaintTop(); } }
  };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); slide = (slide + 1) % slideCount(x.p); repaintTop(); } });
}
async function deckDecide(like) {
  if (deckBusy) return;
  const x = deckQueue()[0], el = document.querySelector('.scard.top'); if (!x || !el) return;
  deckBusy = true;
  const reduce = matchMedia('(prefers-reduced-motion:reduce)').matches;
  el.style.transition = reduce ? 'none' : 'transform .32s ease, opacity .32s';
  el.style.transform = `translate(${like ? 520 : -520}px,30px) rotate(${like ? 24 : -24}deg)`; el.style.opacity = '0';
  await new Promise(r => setTimeout(r, reduce ? 0 : 280));
  slide = 0;
  if (like) {
    S.match.liked = [...(S.match.liked || []), x.p.id]; await store.saveMatchState(S.match);
    store.track('like', {profile: x.p.id, pct: x.m.pct});
    deckBusy = false; drawDeck(); itsAMatch(x.p, x.m);
  } else {
    S.match.passed.push(x.p.id); await store.saveMatchState(S.match); store.dismiss(x.p.id);
    deckDecide.lastPass = x.p.id; store.track('pass', {reason: null, mode: 'deck'});
    deckBusy = false; drawDeck(); whyBar(x.p);
  }
}
// אחרי "לא הפעם": שאלה קצרה ורשות, שמדייקת את המנוע (בלי חלון שקופץ בכל החלקה)
function whyBar(p) {
  const bar = $('whyBar'); if (!bar) return;
  bar.innerHTML = `<div class="whybar" role="group" aria-label="מה לא התאים"><span>מה לא התאים אצל ${esc(p.n)}? (רשות)</span>
    <div>${LEARN_REASONS.map((r, i) => `<button data-wr="${i}">${r.t}</button>`).join('')}</div></div>`;
  bar.querySelectorAll('[data-wr]').forEach(b => b.onclick = async () => {
    const r = LEARN_REASONS[+b.dataset.wr];
    await learnFrom(r, 'pass'); await store.addFeedback('pass', {profile: p.id, reason: r.t});
    bar.innerHTML = ''; toast('תודה. המנוע מדייק את ההתאמות הבאות');
  });
  clearTimeout(whyBar.t); whyBar.t = setTimeout(() => { if (bar.isConnected) bar.innerHTML = ''; }, 7000);
}
// אחרי "רוצה להכיר": מסך "יש קשר!"
function itsAMatch(p, m) {
  document.querySelector('.itsmatch')?.remove();
  const mutual = p.demo;   // פרופילי הדגמה "מחזירים" עניין. משתמש אמיתי יראה אותך ויוכל לענות בשיחה.
  const ov = document.createElement('div');
  ov.className = 'itsmatch'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'יש קשר');
  const op = E.openers(me(), p)[0];
  ov.innerHTML = `<div class="im-in">
    <div class="pair">${avatar({n: S.user.name, hue: 340, photos: S.user.photos})}${avatar(p)}</div>
    <h2>${mutual ? 'יש קשר!' : 'ההתעניינות נשמרה'}</h2>
    <p class="im-sub">${mutual ? `גם ${esc(p.n)} ${HE(p, 'רוצה', 'רוצה')} להכיר` : `${esc(p.n)} ${HE(p, 'תראה', 'יראה')} את הפרופיל שלך`} · ${m.pct}% התאמה</p>
    <div class="im-ice"><small>שאלת פתיחה מתוך מה שמשותף לכם</small><p>${esc(op)}</p></div>
    <button class="btn big im-go" id="imGo">התחלת שיחה משמעותית</button>
    <button class="btn big im-later" id="imLater">להמשיך לגלות</button></div>`;
  document.body.appendChild(ov);
  const close = () => { ov.remove(); document.removeEventListener('keydown', esc_); document.querySelector('.scard.top')?.focus(); };
  const esc_ = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', esc_);
  $('imLater').onclick = close;
  $('imGo').onclick = async () => {
    close(); await startTalk(p.id);
    const c = S.convos[p.id]; if (c && !c.draft && !c.msgs.some(x => x.from === 'me')) { c.draft = op; await store.saveConversation(c); if (chatId === p.id) { $('msgIn').value = op; grow(); } }
  };
  setTimeout(() => $('imGo').focus(), 50);
}
// מקלדת: חץ ימינה = רוצה להכיר, חץ שמאלה = לא הפעם
document.addEventListener('keydown', e => {
  if (location.hash !== '#matches' || S.settings?.view === 'calm' || !$('modal').hidden || document.querySelector('.itsmatch')) return;
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
  if (e.key === 'ArrowRight') { e.preventDefault(); deckDecide(true); }
  if (e.key === 'ArrowLeft') { e.preventDefault(); deckDecide(false); }
});

// ---------- "לא מדויק לי הפעם" + למידה (שדרוג 5) ----------
function passFlow(id) {
  const p = byId(id);
  openModal('לא מדויק לי הפעם', `<p class="sub">בחירה קצרה ודיסקרטית עוזרת למנוע לדייק את ההתאמות הבאות, בלי למלא את השאלון מחדש. ${p.n} לא ${HE(p, 'תדע', 'ידע')} על כך.</p>
    ${LEARN_REASONS.map((r, i) => `<button class="opt" data-lr="${i}">${r.t}</button>`).join('')}
    <button class="linkbtn" id="lrSkip">מעדיף/ה לא לפרט</button>`, b => {
    b.querySelectorAll('[data-lr]').forEach(x => x.onclick = () => doPass(id, LEARN_REASONS[+x.dataset.lr]));
    $('lrSkip').onclick = () => doPass(id, null);
  });
}
async function learnFrom(reason, from) {
  if (!reason) return;
  S.learn.boost[reason.k] = Math.min(4, (S.learn.boost[reason.k] || 0) + 1);
  S.learn.log.push({reason: reason.k, from, at: nowIso()});
  await store.saveLearning(S.learn);
}
async function doPass(id, reason) {
  closeModal();
  await learnFrom(reason, 'pass');
  S.match.passed.push(id); await store.saveMatchState(S.match); store.dismiss(id);
  await store.addFeedback('pass', {profile: id, reason: reason?.t || null});
  store.track('pass', {reason: reason?.k || null});
  const card = document.querySelector(`[data-card="${id}"]`);
  const done = () => { drawMatches(); toast(reason ? 'תודה. המנוע מדייק את ההתאמות הבאות' : 'הבנו. המנוע ממשיך לחפש עבורך'); };
  if (card && !matchMedia('(prefers-reduced-motion:reduce)').matches) { card.classList.add('fade'); setTimeout(done, 320); } else done();
}

// ---------- היכרות ממוקדת (שדרוג 4) ----------
async function toggleFocus() {
  S.settings.focus = !S.settings.focus; await store.saveSettings(S.settings);
  document.querySelectorAll('[data-focus]').forEach(b => b.setAttribute('aria-checked', S.settings.focus));
  toast(S.settings.focus ? 'היכרות ממוקדת פעילה: חיבור אחד בכל פעם' : 'היכרות ממוקדת כבויה');
  if (location.hash === '#matches') drawMatches();
}

// ======================= שיחות =======================
function badge() { const n = liveIds().filter(id => S.convos[id].unread).length; $('badge').textContent = n; $('badge').hidden = !n; }
async function startTalk(id) {
  const act = activeConvo();
  if (S.settings.focus && act && act !== id) { toast('במצב היכרות ממוקדת אפשר שיחה פעילה אחת בכל פעם'); return; }
  if (!S.convos[id]) {
    const p = byId(id);
    S.convos[id] = {id, startedAt: nowIso(), ended: false, unread: false, used: [], sugg: 0, ackRules: false,
      msgs: [{from: 'sys', text: `השיחה עם ${p.n} נפתחה. בחר/י שאלת פתיחה מההצעות, או כתוב/י משהו משלך.`, at: nowIso()}]};
    await store.saveConversation(S.convos[id]); store.track('chat_started', {profile: id});
    if (!p.demo) { const m = match(p); store.recordMatch(id, m, E.reasons(me(), p, m).map(r => r.replace(/<[^>]+>/g, ''))); }
  }
  go('chat-' + id);
}
function drawTalks() {
  const ids = liveIds();
  $('talks').innerHTML = ids.length ? ids.map(id => {
    const p = byId(id), c = S.convos[id], last = [...c.msgs].reverse().find(m => m.from !== 'sys');
    return `<button class="talk ${c.unread ? 'unread' : ''}" data-chat="${id}">${avatar(p, 'sm')}<div><b>${esc(p.n)}, ${p.age}${c.unread ? ' <span class="dot">הודעה חדשה</span>' : ''}</b>
      <span>${c.ended ? 'השיחה הסתיימה בכבוד' : last ? (last.from === 'me' ? 'את/ה: ' : '') + esc(last.text) : 'שאלות פתיחה מחכות לך'}</span></div></button>`;
  }).join('') : `<div class="empty"><h3>עוד אין שיחות</h3><p>שיחה מתחילה מכרטיס התאמה.</p><a class="btn" href="#matches">להתאמות שלי</a></div>`;
  $('talks').querySelectorAll('[data-chat]').forEach(b => b.onclick = () => go('chat-' + b.dataset.chat));
}
async function drawChat() {
  const p = byId(chatId), c = S.convos[chatId], m = match(p);
  if (c.unread) { c.unread = false; await store.saveConversation(c); }
  $('chatAv').outerHTML = avatar(p, 'sm').replace('class="av', 'id="chatAv" class="av');
  $('chatName').textContent = `${p.n}, ${p.age}`;
  $('chatSub').textContent = `${m.pct}% התאמה${p.intentVerified ? ' · פרופיל מאומת כוונה' : ''}`;
  $('rules').hidden = !!c.ackRules;
  $('remind').open = c.msgs.filter(x => x.from === 'me').length === 0;
  $('remindBody').innerHTML = `<p class="lbl">החלום ${HE(p, 'שלה', 'שלו')}</p><p class="quote sm">${esc(p.dt)}</p>
    <p class="lbl">נקודות החיבור שלכם</p><ul class="whys">${E.reasons(me(), p, m).map(r => `<li>${r}</li>`).join('')}</ul>`;
  $('msgWarn').hidden = true;
  if (chatSubId !== chatId && !p.demo) { chatUnsub?.(); chatSubId = chatId; chatUnsub = store.subscribeChat(chatId, receive); } // זמן אמת לשיחה הפעילה
  paintMsgs(); paintSugg();
  $('msgIn').value = c.draft || ''; grow();
}
$('rulesOk').onclick = async () => { const c = S.convos[chatId]; c.ackRules = true; await store.saveConversation(c); $('rules').hidden = true; $('msgIn').focus(); };
function paintMsgs() {
  const c = S.convos[chatId], p = byId(chatId);
  $('msgs').innerHTML = c.msgs.map((x, i) => `<div class="m ${x.from}${x.failed ? ' failed' : ''}"><span class="sr">${x.from === 'me' ? 'את/ה:' : x.from === 'them' ? p.n + ':' : ''}</span>${esc(x.text)}${x.failed ? `<span class="fail">ההודעה לא נשלחה. <button class="lnk" data-retry="${i}">ניסיון חוזר</button></span>` : ''}</div>`).join('');
  $('msgs').querySelectorAll('[data-retry]').forEach(b => b.onclick = () => resend(+b.dataset.retry));
  window.scrollTo(0, document.body.scrollHeight);
  let run = 0; for (let k = c.msgs.length - 1; k >= 0 && c.msgs[k].from !== 'them'; k--) if (c.msgs[k].from === 'me') run++;
  const stop = c.ended || run >= PACE;
  $('pace').hidden = !stop;
  $('pace').textContent = c.ended ? 'השיחה הסתיימה בכבוד.' : `כדי לשמור על קצב מכבד, אפשר לשלוח עד ${PACE} הודעות עד ש${p.n} ${HE(p, 'תענה', 'יענה')}.`;
  $('msgIn').disabled = stop; $('sendBtn').disabled = stop;
  $('sugg').hidden = c.ended;
}
function paintSugg() {
  const c = S.convos[chatId], all = E.openers(me(), byId(chatId)), off = (c.sugg || 0) * 3;
  const pick = [...new Set([0, 1, 2].map(k => all[(off + k) % all.length]))];
  $('sugg').innerHTML = `<p class="lbl">שאלות פתיחה מתוך מה שמשותף לכם</p>${pick.map(t => `<button class="chip" data-s>${esc(t)}</button>`).join('')}
    <button class="linkbtn inline" id="moreSugg">הצעות לפתיחת שיחה</button>`;
  $('sugg').querySelectorAll('[data-s]').forEach(b => b.onclick = () => { $('msgIn').value = b.textContent; grow(); $('msgIn').focus(); saveDraftMsg(); });
  $('moreSugg').onclick = async () => { c.sugg = (c.sugg || 0) + 1; await store.saveConversation(c); paintSugg(); };
}
const grow = () => { const t = $('msgIn'); t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 140) + 'px'; };
const saveDraftMsg = () => { const c = S.convos[chatId]; if (c) { c.draft = $('msgIn').value; store.saveConversation(c); } };
$('msgIn').addEventListener('input', () => { grow(); saveDraftMsg(); $('msgWarn').hidden = true; });
$('msgIn').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('sendForm').requestSubmit(); } });
$('sendForm').onsubmit = async e => {
  e.preventDefault();
  const text = $('msgIn').value.trim(); if (!text || $('msgIn').disabled) return;
  const id = chatId, c = S.convos[id];
  const warn = E.checkMessage(text, c.msgs);                         // סינון בצד לקוח (שדרוג 6)
  if (warn) { $('msgWarn').textContent = warn; $('msgWarn').hidden = false; store.track('message_filtered'); return; }
  c.msgs.push({from: 'me', text, at: nowIso()}); c.draft = ''; c.ackRules = true; $('rules').hidden = true;
  $('msgIn').value = ''; grow();
  await store.saveConversation(c); paintMsgs();
  store.track('message_sent');
  if (byId(id).demo) scheduleReply(id, text);
  else deliver(id, c.msgs.at(-1));
};
// שליחה לענן. בכשל: ההודעה מסומנת "לא נשלחה" עם ניסיון חוזר, בלי להיעלם.
async function deliver(id, msg) {
  const r = await store.sendMessage(id, msg.text);
  if (r.ok) { msg.id = r.id; msg.at = r.at || msg.at; delete msg.failed; } else msg.failed = true;
  await store.saveConversation(S.convos[id]);
  if (chatId === id) paintMsgs();
}
function resend(i) { const c = S.convos[chatId], msg = c.msgs[i]; if (msg) deliver(chatId, msg); }

// ---------- תגובה מדומה (רק לפרופילי הדגמה) ----------
function replyFor(p, text, c) {
  const vals = p.a[1].map(x => VALUES[x]);
  const back = ['ומה איתך?', 'ואצלך, איך זה נראה?', 'מעניין אותי לשמוע מה את/ה חושב/ת על זה.', 'ומה החלום שלך?'];
  const topics = [
    {k: 'hello', re: /^(היי|הי|שלום|ערב טוב|בוקר טוב|נעים)/, r: () => `נעים מאוד גם לי, ${S.user.name}. שמחתי לראות את ההתאמה בינינו.`},
    {k: 'dream', re: /חלום|לחלום|שאיפ|מטרה|הגשמ/, r: () => `האמת שזה הדבר שהכי מניע אותי: ${p.dt}`},
    {k: 'shabbat', re: /שבת|חג|קידוש|שישי|חמין|חלות|סדר/, r: () => p.shab || 'שבת בשבילי זה זמן לעצור ולהיות עם האנשים שאני אוהב/ת.'},
    {k: 'home', re: /משפח|ילד|בית|הורים|אמא|אבא|נכד/, r: () => `כשאני ${HE(p, 'חושבת', 'חושב')} על הבית שלי, אני רואה ${p.vis.replace(/\.$/, '')}.`},
    {k: 'faith', re: /אמונ|תפיל|השם|רוחני|תורה|כנסת|קדוש|מצו/, r: () => `${QS[3].o[p.a[3]]}. זה מלווה אותי במיוחד בהחלטות הגדולות.`},
    {k: 'talk', re: /ריב|ויכוח|קשה|אתגר|מחלוקת|כעס|בעי/, r: () => `אצלי זה ${QS[4].o[p.a[4]]}. למדתי מהבית שזה מה ששומר על קשר לאורך זמן.`},
    {k: 'work', re: /עבוד|קריירה|לימוד|מקצוע|תואר|עוסק/, r: () => `${p.job ? 'אני ' + p.job + '. ' : ''}בעיניי ${QS[5].o[p.a[5]]}. ככה אני ${HE(p, 'מרגישה', 'מרגיש')} שנכון לי.`},
    {k: 'values', re: /ערך|ערכים|כנות|כבוד|נתינה|נאמנות|צמיחה|הומור/, r: () => `שלושת הערכים שאני לא ${HE(p, 'מוותרת', 'מוותר')} עליהם: ${vals.join(', ')}.`},
    {k: 'day', re: /יום טוב|יום-יום|יומיום|בוקר|ערב|סוף יום|קטן/, r: () => `בסוף יום הכי חשוב לי להרגיש ${QS[6].o[p.a[6]].replace(/^ש/, '')}. כל השאר מסתדר.`}
  ];
  const t = topics.find(x => x.re.test(text) && !c.used.includes(x.k));
  const defaults = ['אהבתי את מה שכתבת. זה לא מובן מאליו לשמוע דברים כאלה בשיחה ראשונה.', 'יש בזה משהו שמזכיר לי את הבית שגדלתי בו.',
    `אני ${HE(p, 'מעריכה', 'מעריך')} את הכנות. זה בדיוק מה שחיפשתי כשנרשמתי לכאן.`, `צריך לחשוב על זה רגע. אבל אני ${HE(p, 'מרגישה', 'מרגיש')} שאנחנו מדברים באותה שפה.`];
  const n = c.msgs.filter(x => x.from === 'them').length;
  const body = t ? (c.used.push(t.k), t.r()) : defaults[n % defaults.length];
  return body + (/\?/.test(text) || n % 2 === 0 ? ' ' + back[n % back.length] : '');
}
const typing = new Set();
function scheduleReply(id, text) {
  if (typing.has(id)) return;
  const p = byId(id); typing.add(id);
  setTimeout(() => { if (chatId === id) { $('typing').hidden = false; $('typingName').textContent = `${p.n} ${HE(p, 'כותבת', 'כותב')}…`; } }, 600);
  setTimeout(async () => {
    typing.delete(id); $('typing').hidden = true;
    const c = S.convos[id]; if (!c || c.ended || S.settings.blocked.includes(id)) return;
    const last = [...c.msgs].reverse().find(x => x.from === 'me')?.text || text;
    await receive(id, {from: 'them', text: replyFor(p, last, c), at: nowIso()});
  }, 1600 + Math.min(text.length * 18, 1600));
}
async function receive(id, msg) {
  if (!byId(id) && cloud()) {                                         // מישהו כתב לך לראשונה: טוענים את השיחה והפרופיל מהענן
    const all = await store.listConversations();
    Object.values(all).forEach(c => { if (c.partner && !S.cands.some(p => p.id === c.partner.id)) S.cands.push({...c.partner, convoOnly: true}); });
    S.convos = {...all, ...S.convos};
    if (S.convos[id] && !S.convos[id].msgs.some(x => x.id === msg.id)) S.convos[id].msgs.push(msg);
    if (S.convos[id]) { S.convos[id].unread = chatId !== id; await store.saveConversation(S.convos[id]); await note('message', `${byId(id)?.n || 'מישהו'} ${HE(byId(id) || {g: 'f'}, 'כתבה', 'כתב')} לך בשיחה`, id); }
    if (location.hash === '#talks') drawTalks();
    badge(); return;
  }
  let c = S.convos[id];
  if (!c) c = S.convos[id] = {id, startedAt: nowIso(), ended: false, unread: false, used: [], sugg: 0, ackRules: false, msgs: []};
  if (msg.id && c.msgs.some(x => x.id === msg.id)) return;          // כבר התקבלה (האזנה כללית + ממוקדת)
  c.msgs.push(msg);
  if (chatId !== id) { c.unread = true; await note('message', `${byId(id)?.n || 'מישהו'} ${HE(byId(id) || {g: 'f'}, 'כתבה', 'כתב')} לך בשיחה`, id); }
  await store.saveConversation(c);
  if (chatId === id) paintMsgs();
  badge();
}

// הצד השני שינה סטטוס (למשל סיים בכבוד)
async function matchChanged(id, status) {
  const c = S.convos[id], p = byId(id);
  if (!c || !p || status !== 'closed_respectfully' || c.ended) return;
  c.ended = true; c.endedAt = nowIso();
  c.msgs.push({from: 'sys', text: `${p.n} ${HE(p, 'בחרה', 'בחר')} לסיים את השיחה בכבוד. תודה על השיחה, והמנוע ממשיך לחפש עבורך.`, at: nowIso()});
  await store.saveConversation(c);
  if (chatId === id) paintMsgs(); else { c.unread = true; badge(); }
}

// ---------- אפשרויות, סיום בכבוד, דיווח/חסימה ----------
const ENDS = p => [
  `היה לי נעים להכיר אותך. ${U('אני מרגיש', 'אני מרגישה')} שאנחנו בדרכים קצת שונות, ו${U('מאחל', 'מאחלת')} לך בהצלחה מכל הלב.`,
  `תודה על השיחה. ${U('אני לא מרגיש', 'אני לא מרגישה')} שזה הכיוון בשבילי, אבל היה נעים מאוד.`,
  `${U('אני רוצה להיות כן', 'אני רוצה להיות כנה')}: אני לא רואה אותנו ממשיכים. ${U('מאחל', 'מאחלת')} לך למצוא בדיוק את מה ש${HE(p, 'את מחפשת', 'אתה מחפש')}.`
];
const REPORT_WHY = ['התחזות או פרטים כוזבים', 'הטרדה או לחץ', 'תוכן פוגעני או מיני', 'ספאם או ניסיון למכור משהו', 'בקשת כסף', 'סיבה אחרת'];
$('chatMore').onclick = () => {
  const c = S.convos[chatId];
  openModal('אפשרויות שיחה', `<div class="menu">
    ${c.ended ? '' : '<button class="opt" data-m="end"><b>סיום שיחה בכבוד</b><span class="sub">הודעת סיום מכבדת ומשוב קצר שמדייק את ההתאמות</span></button>'}
    <button class="opt" data-m="safe"><b>דיווח / חסימה</b><span class="sub">הסתרה מיידית של הפרופיל ותיעוד</span></button></div>`,
    b => b.querySelectorAll('[data-m]').forEach(x => x.onclick = () => (x.dataset.m === 'end' ? endFlow : safeFlow)()));
};
$('chatSafe').onclick = () => safeFlow();
function endFlow() {
  const p = byId(chatId); let msg = 0, why = null;
  openModal('סיום שיחה בכבוד', `<p class="lbl">ההודעה ש${HE(p, 'תקבל', 'יקבל')}</p>
    ${ENDS(p).map((t, i) => `<button class="opt" data-e="${i}" aria-pressed="${i === 0}">${esc(t)}</button>`).join('')}
    <p class="lbl">מה לא היה מדויק? (רק בשבילנו, עוזר לדייק את ההתאמות הבאות)</p>
    <div class="pills">${LEARN_REASONS.map((r, i) => `<button class="opt" data-w="${i}" aria-pressed="false">${r.t}</button>`).join('')}</div>
    <label class="field" style="margin-top:12px"><span>מילה נוספת (רשות)</span><textarea id="endNote" maxlength="300"></textarea></label>
    <button class="btn big" id="endGo">סיום השיחה</button>`, b => {
    b.querySelectorAll('[data-e]').forEach(x => x.onclick = () => { msg = +x.dataset.e; b.querySelectorAll('[data-e]').forEach(y => y.setAttribute('aria-pressed', y === x)); });
    b.querySelectorAll('[data-w]').forEach(x => x.onclick = () => { why = why === +x.dataset.w ? null : +x.dataset.w; b.querySelectorAll('[data-w]').forEach(y => y.setAttribute('aria-pressed', +y.dataset.w === why)); });
    $('endGo').onclick = async () => {
      const c = S.convos[chatId], reason = why === null ? null : LEARN_REASONS[why];
      c.msgs.push({from: 'me', text: ENDS(p)[msg], at: nowIso()}, {from: 'sys', text: 'השיחה הסתיימה. תודה שבחרת לסיים בכבוד.', at: nowIso()});
      c.ended = true; c.endedAt = nowIso();
      await store.saveConversation(c); store.endConversation(p.id);
      await learnFrom(reason, 'end');
      await store.addFeedback('chat_end', {profile: p.id, reason: reason?.t || null, note: $('endNote').value.trim()});
      store.track('chat_ended', {reason: reason?.k || null});
      closeModal(); paintMsgs(); toast(S.settings.focus ? 'השיחה הסתיימה בכבוד. ההתאמות חזרו' : 'השיחה הסתיימה בכבוד');
    };
  });
}
function safeFlow() {
  const p = byId(chatId); let why = null;
  openModal('דיווח / חסימה', `<p>${p.n} ${HE(p, 'תוסתר', 'יוסתר')} מיד, לא ${HE(p, 'תוכל', 'יוכל')} לראות אותך או לכתוב לך, והשיחה תישמר כתיעוד.</p>
    <p class="lbl">מה קרה? (רשות, עוזר לצוות הבטיחות)</p>${REPORT_WHY.map((t, i) => `<button class="opt" data-r="${i}" aria-pressed="false">${t}</button>`).join('')}
    <label class="field"><span>פרטים נוספים (רשות)</span><textarea id="repNote" maxlength="500"></textarea></label>
    <div class="row"><button class="btn pom" id="repGo">חסימה ודיווח</button><button class="btn ghost" id="blkOnly">חסימה בלבד</button></div>`, b => {
    b.querySelectorAll('[data-r]').forEach(x => x.onclick = () => { why = +x.dataset.r; b.querySelectorAll('[data-r]').forEach(y => y.setAttribute('aria-pressed', y === x)); });
    $('repGo').onclick = async () => {
      await store.report(p.id, {reason: why === null ? 'לא צוין' : REPORT_WHY[why], note: $('repNote').value.trim(), block: true, transcript: S.convos[chatId].msgs.slice(-30)});
      store.track('report'); await doBlock(p.id, 'הפרופיל הוסתר והדיווח נשמר. תודה ששמרת על הקהילה');
    };
    $('blkOnly').onclick = () => doBlock(p.id, 'הפרופיל הוסתר');
  });
}
async function doBlock(id, msg) {
  if (!S.settings.blocked.includes(id)) S.settings.blocked.push(id);
  await store.saveSettings(S.settings); store.track('block'); closeModal(); go('talks'); toast(msg);
}

// ======================= החזון שלי =======================
function drawVision() {
  const u = S.user, a = S.answers.a, tr = trustOf(u, S.answers);
  $('idCard').innerHTML = `<article class="idc">
    <div class="idc-h"><span>תעודת זהות ערכית</span><span>קשר אמיתי</span></div>
    <div class="idc-top">${u.photos?.[0] ? `<div class="av has-ph"><img src="${esc(u.photos[0])}" alt=""></div>` : `<div class="av" style="background:var(--grad)">${esc(u.name[0])}</div>`}
      <div class="who"><b>${esc(u.name)}, ${u.age}</b><span>${esc(u.region)}</span>${tr.verified ? '<span class="trust">פרופיל מאומת כוונה</span>' : ''}</div></div>
    <ul class="trust-list">${tr.steps.map(s => `<li class="${s.ok ? 'ok' : 'todo'}">${s.t}<span class="sr">${s.ok ? ' – הושלם' : ' – חסר'}</span></li>`).join('')}</ul>
    <p class="lbl">החלום הגדול</p><p class="quote">${esc(S.answers.dreamText || DREAMS[a[0]])}</p>
    <p class="lbl">ערכי יסוד</p><p class="vals">${a[1].map(x => `<span>${VALUES[x]}</span>`).join('')}</p>
    <dl class="rows">${QS.map((q, i) => `<div><dt>${q.s}</dt><dd>${answerText(i, a[i])}</dd><button class="linkbtn inline" data-editq="${i}" aria-label="עדכון ${q.s}">עדכון</button></div>`).join('')}</dl>
    ${u.details && Object.values(u.details).some(v => v != null && v !== false) ? `<p class="lbl">פרטים</p><dl class="rows">${DETAILS.filter(x => u.details[x.k] != null).map(x => `<div><dt>${x.t}</dt><dd>${esc(optText(x.k, u.details[x.k], u.g))}${x.sensitive && !u.details.originVisible ? ' <span class="sub" style="display:inline">(רק אצלך)</span>' : ''}</dd><a class="linkbtn inline" href="#details">עדכון</a></div>`).join('')}</dl>` : ''}
    <p class="sub">הסכמה לתנאים ולשימוש במידע רגיש: ${new Date(u.consents?.at || Date.now()).toLocaleDateString('he-IL')}</p></article>`;
  $('idCard').querySelectorAll('[data-editq]').forEach(b => b.onclick = () => startEdit(+b.dataset.editq));
  const d = digest();
  $('digest').innerHTML = S.settings.digest ? `<div class="dg">
      <div><b>${d.matches}</b><span>התאמות פעילות</span></div><div><b>${d.active}</b><span>שיחות פעילות</span></div>
      <div><b>${d.sent}</b><span>הודעות שכתבת</span></div><div><b>${d.ended}</b><span>סיומים בכבוד</span></div></div>
      <p class="sub">${d.active ? 'יש לך שיחה פתוחה. אין צורך למהר: תשובה אחת מכל הלב שווה יותר מעשר מהירות.' : d.matches ? 'יש התאמות שמחכות לשיחה, כשיתאים לך.' : 'שקט השבוע. המנוע ממשיך לחפש עבורך, ותקבל/י עדכון רק כשיש משהו מדויק.'}</p>`
    : '<p class="sub">הסיכום השבועי כבוי. אפשר להפעיל בהגדרות למטה.</p>';
  const bs = Object.entries(S.learn.boost).filter(([, v]) => v > 0);
  const label = {dream: 'החלום והשאיפות', home: 'החזון המשפחתי', faith: 'אורח החיים והאמונה', talk: 'התקשורת וקצב החיים'};
  $('learnBox').innerHTML = bs.length ? `<p class="sub">לפי הבחירות שלך ב"לא מדויק לי הפעם" וב"סיום בכבוד", המנוע נותן משקל גבוה יותר ל:</p>
    <ul class="whys">${bs.map(([k, v]) => `<li><b>${label[k]}</b>: משקל פי ${Math.min(2, 1 + .25 * v).toFixed(2).replace(/\.?0+$/, '')}</li>`).join('')}</ul>
    <button class="linkbtn inline" id="resetLearn">איפוס הלמידה</button>`
    : '<p class="sub">עדיין לא. כשתסמן/י "לא מדויק לי הפעם" או תסיים/י שיחה בכבוד ותבחר/י סיבה, המנוע ידייק את ההתאמות הבאות לפיה.</p>';
  if ($('resetLearn')) $('resetLearn').onclick = async () => { S.learn = {boost: {dream: 0, home: 0, faith: 0, talk: 0}, log: []}; await store.saveLearning(S.learn); drawVision(); toast('הלמידה אופסה'); };
  $('pause').setAttribute('aria-checked', S.settings.paused);
  $('notify').setAttribute('aria-checked', S.settings.notify);
  $('digestTog').setAttribute('aria-checked', S.settings.digest);
  document.querySelectorAll('[data-focus]').forEach(b => b.setAttribute('aria-checked', !!S.settings.focus));
  const bl = S.settings.blocked;
  $('blockedList').innerHTML = bl.length ? bl.map(id => `${esc(byId(id)?.n || 'משתמש')} <button class="linkbtn inline" data-unblock="${esc(id)}">ביטול חסימה</button>`).join('<br>') : 'אין';
  $('blockedList').querySelectorAll('[data-unblock]').forEach(b => b.onclick = async () => { S.settings.blocked = bl.filter(x => x !== b.dataset.unblock); await store.saveSettings(S.settings); drawVision(); toast('החסימה בוטלה'); });
  $('installRow').hidden = matchMedia('(display-mode: standalone)').matches;
  $('accountRow').hidden = !(cloud() && session);
  $('accountEmail').textContent = session?.email ? `מחובר/ת כ-${session.email}` : '';
  store.listFeedback().then(f => { const n = f.filter(x => x.type === 'pilot').length; $('fbCount').textContent = n ? `נשלחו ${n} משובים. תודה!` : '3 שאלות קצרות.'; });
}
$('editAll').onclick = () => startEdit();
$('signOut').onclick = async () => {
  inboxUnsub?.(); inboxUnsub = null;
  await store.signOut(); await store.clearDevice();   // החשבון נשאר בענן; רק המכשיר מתנקה
  session = null; await loadState(); go('welcome'); toast('יצאת מהחשבון. אפשר להיכנס שוב בכל רגע');
};
const toggle = (key, on, off) => async () => { S.settings[key] = !S.settings[key]; await store.saveSettings(S.settings); drawVision(); toast(S.settings[key] ? on : off); };
$('pause').onclick = toggle('paused', 'הפרופיל הושהה. אפשר לחזור בכל רגע', 'הפרופיל פעיל שוב');
$('notify').onclick = toggle('notify', 'עדכונים שקטים פעילים', 'העדכונים כבויים');
$('digestTog').onclick = toggle('digest', 'הסיכום השבועי פעיל', 'הסיכום השבועי כבוי');
$('export').onclick = async () => {
  const json = JSON.stringify(await store.exportAll(), null, 2);
  openModal('ייצוא הנתונים שלי', `<p class="sub">כל מה שנשמר עלייך, בפורמט JSON.</p><textarea class="out" readonly>${esc(json)}</textarea>
    <div class="row"><button class="btn" id="dl">הורדת קובץ</button><button class="btn ghost" id="cp">העתקה</button></div>`, () => {
    $('dl').onclick = () => download('kesher-my-data.json', json, 'application/json');
    $('cp').onclick = () => copyText(json, 'הנתונים הועתקו');
  });
};
$('delete').onclick = () => {
  let armed = false;
  openModal('מחיקת חשבון ונתונים', `<p>זה ימחק לצמיתות את הפרופיל, התשובות, ההתאמות, השיחות והמשובים. אי אפשר לשחזר.</p><p class="sub">כדאי לייצא את הנתונים לפני כן.</p>
    <div class="row"><button class="btn pom" id="delGo">כן, למחוק הכל</button><button class="btn ghost" id="delNo">ביטול</button></div>`, () => {
    $('delNo').onclick = closeModal;
    $('delGo').onclick = async () => {
      if (!armed) { armed = true; $('delGo').textContent = 'לחיצה נוספת לאישור סופי'; return; }
      const ok = await store.deleteAll();
      if (ok === false) { $('delGo').textContent = 'כן, למחוק הכל'; armed = false; return; }   // שגיאת רשת: ההודעה כבר מוצגת
      session = null; await loadState(); closeModal(); go('welcome'); toast('החשבון וכל הנתונים נמחקו');
    };
  });
};
$('copyLink').onclick = () => copyText(location.href.split('#')[0], 'הקישור לפיילוט הועתק. אפשר להדביק בוואטסאפ');

// ---------- משוב פיילוט ----------
function openFeedback() {
  let rate = null;
  openModal('משוב על החוויה', `<p class="sub">3 שאלות קצרות שיעזרו לשפר את קשר אמיתי.</p>
    <label class="field"><span>מה הכי אהבת ברעיון ובזרימה?</span><textarea id="fbA" maxlength="600" autofocus></textarea></label>
    <label class="field"><span>איפה משהו הרגיש לא ברור, ארוך או מסורבל?</span><textarea id="fbB" maxlength="600"></textarea></label>
    <div class="field"><span id="rateL">מ-1 עד 5: עד כמה זה הרגיש שונה וטוב יותר מאפליקציות הכרויות רגילות?</span>
      <div class="seg rate" role="group" aria-labelledby="rateL">${[1, 2, 3, 4, 5].map(n => `<button data-rate="${n}" aria-pressed="false">${n}</button>`).join('')}</div>
      <div class="rate-l"><span>לא שונה</span><span>שונה וטוב בהרבה</span></div></div>
    <button class="btn big" id="fbGo" disabled>שמירת המשוב</button>`, b => {
    const check = () => { $('fbGo').disabled = !(rate && ($('fbA').value.trim() || $('fbB').value.trim())); };
    b.querySelectorAll('[data-rate]').forEach(x => x.onclick = () => { rate = +x.dataset.rate; b.querySelectorAll('[data-rate]').forEach(y => y.setAttribute('aria-pressed', y === x)); check(); });
    $('fbA').oninput = check; $('fbB').oninput = check;
    $('fbGo').onclick = async () => {
      const data = {liked: $('fbA').value.trim(), unclear: $('fbB').value.trim(), rating: rate, name: S.user?.name || ''};
      const e = await store.addFeedback('pilot', data); store.track('feedback', {rating: rate});
      const sum = ['משוב פיילוט – קשר אמיתי', `תאריך: ${new Date(e.createdAt).toLocaleString('he-IL')}`, `שם: ${data.name}`, '',
        `מה הכי אהבתי: ${data.liked || '-'}`, `מה הרגיש לא ברור, ארוך או מסורבל: ${data.unclear || '-'}`, `עד כמה שונה וטוב יותר (1–5): ${data.rating}`].join('\n');
      $('mTitle').textContent = 'תודה על המשוב';
      $('mBody').innerHTML = `<p>המשוב נשמר. אפשר להעתיק סיכום מסודר ולשלוח למי שהזמין אותך לפיילוט.</p><textarea class="out" readonly>${esc(sum)}</textarea><button class="btn big" id="fbCopy">העתקת סיכום</button>`;
      $('fbCopy').onclick = () => copyText(sum, 'הסיכום הועתק');
      if (location.hash === '#vision') drawVision();
    };
  });
}

// ======================= מסך מייסד (שדרוג 8) =======================
const isAdmin = () => { try { return sessionStorage.getItem('kesher.admin') === '1'; } catch (e) { return false; } };
$('adminBack').onclick = () => history.length > 1 ? history.back() : go('welcome');
$('adminLogin').onsubmit = e => {
  e.preventDefault();
  if ($('adminPw').value !== C.adminPassword) { $('adminErr').hidden = false; return; }
  try { sessionStorage.setItem('kesher.admin', '1'); } catch (err) {}
  $('adminPw').value = ''; drawAdmin();
};
async function drawAdmin() {
  const ok = isAdmin();
  $('adminLogin').hidden = ok; $('adminBody').hidden = !ok; $('adminErr').hidden = true;
  if (!ok) { setTimeout(() => $('adminPw').focus(), 50); return; }
  const st = await store.adminStats();
  const pc = (a, b) => b ? Math.round(a / b * 100) : 0;
  const tiles = [['נרשמים', st.signups], ['השלימו אימות', st.verified], ['השלימו 7 שאלות', `${st.quizComplete} (${pc(st.quizComplete, st.signups)}%)`],
    ['התאמות שהוצגו', st.matchesShown], ['שיחות שנפתחו', st.chatsStarted], ['הודעות', st.messages],
    ['סיומים בכבוד', st.chatsEnded], ['"לא מדויק לי"', st.passes], ['חסימות', st.blocks], ['דיווחים', st.reports.length]];
  const funnel = [['נרשמו', st.signups], ['אימתו', st.verified], ['השלימו שאלון', st.quizComplete], ['פתחו שיחה', st.chatsStarted]];
  const reasonCount = {}; st.closures.forEach(f => { const r = f.data.reason || 'ללא סיבה'; reasonCount[r] = (reasonCount[r] || 0) + 1; });
  const avg = st.feedback.length ? (st.feedback.reduce((s, f) => s + (f.data.rating || 0), 0) / st.feedback.length).toFixed(1) : '-';
  $('adminBody').innerHTML = `
    <p class="note">${st.mode === 'local' ? 'מצב מקומי: הנתונים כאן הם של המכשיר הזה בלבד. אחרי חיבור Supabase (config.js) יוצגו נתוני כל הנסיינים.' : 'מצב ענן: נתונים מכל הנסיינים.'}${st.cloudError ? ' ' + esc(st.cloudError) : ''}</p>
    <div class="tiles">${tiles.map(([t, v]) => `<div><b>${esc(v)}</b><span>${t}</span></div>`).join('')}</div>
    <h3 class="sec">משפך</h3><div class="cats">${funnel.map(([t, v]) => `<div class="cat"><span>${t}</span><div class="bar"><i style="width:${pc(v, funnel[0][1] || 1)}%"></i></div><b>${v}</b></div>`).join('')}</div>
    <h3 class="sec">משובי נסיינים (${st.feedback.length}) · ממוצע ${avg} מתוך 5</h3>
    <div class="fbl">${st.feedback.length ? st.feedback.slice().reverse().map(f => `<article><p class="sub">${esc(f.data.name || '')} · ${new Date(f.createdAt).toLocaleString('he-IL')} · ${f.data.rating}/5</p>
      <p><b>אהבתי:</b> ${esc(f.data.liked || '-')}</p><p><b>לא ברור:</b> ${esc(f.data.unclear || '-')}</p></article>`).join('') : '<p class="sub">עוד אין משובים.</p>'}</div>
    <h3 class="sec">סיבות ל"לא מדויק" ולסיום שיחה</h3>
    <ul class="whys">${Object.entries(reasonCount).map(([r, n]) => `<li>${esc(r)}: <b>${n}</b></li>`).join('') || '<li>אין עדיין</li>'}</ul>
    <h3 class="sec">דיווחים</h3>
    <ul class="whys">${st.reports.map(r => `<li>${esc(byId(r.data.partnerId)?.n || r.data.partnerId || '')} · ${esc(r.data.reason)} · ${new Date(r.createdAt).toLocaleString('he-IL')}</li>`).join('') || '<li>אין דיווחים</li>'}</ul>
    <div class="row"><button class="btn" id="adJson">ייצוא JSON</button><button class="btn ghost" id="adTxt">העתקת סיכום טקסט</button></div>
    <button class="linkbtn" id="adOut">יציאה ממסך המייסד</button>`;
  const text = ['סיכום פיילוט – קשר אמיתי', new Date().toLocaleString('he-IL'), '', ...tiles.map(([t, v]) => `${t}: ${v}`), `ממוצע דירוג: ${avg}`, '',
    'משובים:', ...st.feedback.map(f => `- (${f.data.rating}/5) ${f.data.name || ''}: אהבתי: ${f.data.liked || '-'} | לא ברור: ${f.data.unclear || '-'}`)].join('\n');
  $('adJson').onclick = () => download('kesher-pilot-stats.json', JSON.stringify(st, null, 2), 'application/json');
  $('adTxt').onclick = () => copyText(text, 'הסיכום הועתק');
  $('adOut').onclick = () => { try { sessionStorage.removeItem('kesher.admin'); } catch (e) {} drawAdmin(); };
}
// לחיצה ארוכה על הלוגו פותחת את מסך המייסד
let lp = null;
$('logo').addEventListener('pointerdown', () => { lp = setTimeout(() => { lp = 'fired'; go('admin'); }, 800); });
['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => $('logo').addEventListener(ev, () => { if (lp !== 'fired') clearTimeout(lp); }));
$('logo').addEventListener('click', e => { if (lp === 'fired') { e.preventDefault(); lp = null; } });

// ======================= PWA (שדרוג 10) =======================
let installEvt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
$('install').onclick = async () => {
  if (installEvt) { installEvt.prompt(); await installEvt.userChoice; installEvt = null; return; }
  openModal('התקנה למסך הבית', `<p><b>באייפון (Safari):</b> כפתור השיתוף בתחתית המסך, ואז "הוספה למסך הבית".</p>
    <p><b>באנדרואיד (Chrome):</b> תפריט שלוש הנקודות, ואז "התקנת האפליקציה" או "הוספה למסך הבית".</p>
    <p class="sub">אחרי ההתקנה קשר אמיתי נפתחת כמו אפליקציה רגילה, בלי שורת כתובת.</p>`);
};
if ('serviceWorker' in navigator && location.protocol === 'https:' && window.top === window.self) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

// ======================= הפעלה =======================
// האזנה להודעות חיות. נקראת בהפעלה, ושוב אחרי הרשמה/כניסה (כשיש סשן חדש).
let inboxUnsub = null;
function startRealtime() { inboxUnsub?.(); inboxUnsub = store.subscribeMessages(receive, matchChanged); }
async function loadState() {
  [S.user, S.answers, S.draft, S.match, S.learn, S.convos, S.settings, S.notes] = await Promise.all([
    store.getUser(), store.getAnswers(), store.getDraft(), store.getMatchState(), store.getLearning(),
    store.listConversations(), store.getSettings(), store.listNotifications()]);
  S.match.notified = S.match.notified || [];
  S.prefs = S.user ? (await store.getPrefs()) || defaultPrefs() : null;
  S.cands = S.user ? await store.listCandidates(S.user) : [];
  // שותפים לשיחה שלא ברשימת המועמדים (למשל מתחת לסף אצלך) עדיין צריכים להופיע בשיחות
  Object.values(S.convos).forEach(c => { if (c.partner && !S.cands.some(p => p.id === c.partner.id)) S.cands.push({...c.partner, convoOnly: true}); });
}
(async function init() {
  store = await window.createStorageService();
  $('modeTag').textContent = cloud() ? 'מחובר' : 'פיילוט';
  session = await store.getSession();
  await loadState();
  if (cloud() && session && !S.user && !location.hash.startsWith('#admin')) location.hash = 'signup'; // נכנס דרך קישור במייל, עוד בלי פרופיל
  if (S.answers) { await checkNewMatches(); await weeklyDigest(); }
  if (/[?&]debug\b/.test(location.search)) window.__kesher = {S, get store() { return store; }}; // כלי פיתוח בלבד
  startRealtime();
  route();
  setTimeout(checkLegal, 600);
})();
}
