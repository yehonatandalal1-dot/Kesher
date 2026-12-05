/* קשר – storageService
   ------------------------------------------------------------------
   שכבת נתונים אחת לכל האפליקציה, async, עם אותו ממשק בשני מצבים:
     • LocalAdapter – כשאין חיבור מוגדר. שומר בדפדפן, עם פרופילי הדגמה. תמיד עובד.
     • CloudAdapter – Supabase (Auth + Postgres + Realtime), לפי supabase_schema.sql.
   ממשק:
     auth:          getSession, sendCode(email), verifyCode(email, code), signUpPassword(email, pw), signInPassword(email, pw), signOut
     profile:       getUser, saveUser, getAnswers, saveAnswers, getDraft, saveDraft
     matching:      listCandidates(user), recordMatch(partnerId, m, reasons), dismiss(partnerId), getMatchState, saveMatchState, getLearning, saveLearning
     chat:          listConversations, saveConversation, sendMessage(partnerId, text) → {ok, id}, endConversation(partnerId),
                    subscribeMessages(onMessage, onMatch) → unsubscribe, subscribeChat(partnerId, onMessage) → unsubscribe
     safety:        getSettings, saveSettings, report(partnerId, data)
     updates:       listNotifications, addNotification, markNotificationsRead
     pilot:         addFeedback, listFeedback, track, adminStats
     account:       exportAll, deleteAll (כולל הענן), clearDevice (רק המכשיר), syncPending
   שגיאות רשת במצב ענן לא מפילות את הממשק: הנתונים נשמרים במכשיר, ונשלח אירוע 'kesher:net' עם הודעה בעברית.
   ------------------------------------------------------------------ */
(() => {
const now = () => new Date().toISOString();

// ---------- הודעות שגיאה בעברית ----------
function heError(e) {
  const m = String(e?.message || e?.error_description || e || '');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'אין חיבור לאינטרנט כרגע. השינויים נשמרו במכשיר, ונשלים כשהחיבור יחזור.';
  if (/Invalid login credentials/i.test(m)) return 'האימייל או הסיסמה לא נכונים.';
  if (/Email not confirmed/i.test(m)) return 'צריך לאשר את כתובת המייל. בדוק/י את תיבת הדואר (גם בספאם).';
  if (/rate limit|too many|security purposes|over_email_send_rate/i.test(m)) return 'נשלחו יותר מדי בקשות. נסה/י שוב בעוד דקה.';
  if (/expired|invalid.*(token|otp)|token.*invalid|otp/i.test(m)) return 'הקוד לא תקין או שפג תוקפו. אפשר לבקש קוד חדש.';
  if (/already registered|already exists|user_already_exists/i.test(m)) return 'כבר יש חשבון עם המייל הזה. אפשר להיכנס.';
  if (/password/i.test(m) && /(6|8|short|weak|length)/i.test(m)) return 'הסיסמה קצרה או חלשה מדי. כדאי לפחות 8 תווים.';
  if (/valid email|invalid email|email address/i.test(m)) return 'כתובת המייל לא תקינה.';
  if (/Failed to fetch|NetworkError|network|fetch|timeout|ECONN/i.test(m)) return 'אין חיבור לשרת כרגע. השינויים נשמרו במכשיר. אפשר לנסות שוב.';
  if (/row-level security|permission denied|JWT|not authenticated|42501/i.test(m)) return 'אין הרשאה לפעולה הזו. ייתכן שצריך להיכנס מחדש לחשבון.';
  return 'משהו השתבש בחיבור. השינויים נשמרו במכשיר, ואפשר לנסות שוב.';
}
const emit = (msg, canRetry) => window.dispatchEvent(new CustomEvent('kesher:net', {detail: {msg, canRetry}}));

// =============================== Local =================================
function createLocalAdapter() {
  const NS = 'kesher.app.v1:';
  const KEYS = ['user', 'answers', 'draft', 'prefs', 'matchState', 'learning', 'conversations', 'settings', 'notifications', 'feedback', 'events'];
  const read = (k, d = null) => { try { const v = JSON.parse(localStorage.getItem(NS + k)); return v ?? d; } catch (e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(NS + k, JSON.stringify(v)); } catch (e) {} };
  const push = (k, item, cap = 500) => { const l = read(k, []); l.push(item); write(k, l.slice(-cap)); return item; };
  return {
    mode: 'local', read, write, KEYS,
    // auth (פיילוט: קוד דמו במסך במקום מייל)
    async getSession() { const u = read('user'); return u?.verified ? {userId: u.id, email: u.email} : null; },
    async sendCode(email) { const code = String(Math.floor(1000 + Math.random() * 9000)); write('pendingCode', {email, code}); return {ok: true, demoCode: code}; },
    async verifyCode(email, code) { const p = read('pendingCode'); const ok = !!p && p.code === String(code).trim(); if (ok) localStorage.removeItem(NS + 'pendingCode'); return ok ? {ok} : {ok, error: 'הקוד לא תואם. אפשר לנסות שוב.'}; },
    async signUpPassword() { return {ok: false, error: 'במצב פיילוט מקומי אין סיסמה. משתמשים בקוד.'}; },
    async signInPassword() { return {ok: false, error: 'במצב פיילוט מקומי אין סיסמה. משתמשים בקוד.'}; },
    async signOut() {},
    // profile
    async getUser() { return read('user'); },
    async saveUser(u) { const v = {...u, id: u.id || 'local-' + Date.now()}; write('user', v); return v; },
    async getAnswers() { return read('answers'); },
    async saveAnswers(a) { const v = {...a, updatedAt: now()}; write('answers', v); return v; },
    async getDraft() { return read('draft'); },
    async saveDraft(d) { write('draft', d); },
    async getPrefs() { return read('prefs'); },
    async savePrefs(p) { write('prefs', p); },
    // תמונות: במצב מקומי נשמרות במכשיר (דחוסות)
    async uploadPhoto(blob) { return new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => res(null); r.readAsDataURL(blob); }); },
    async removePhoto() { return true; },
    // matching
    async listCandidates(user) { return K.PROFILES.filter(p => p.g === user.seek); },
    async recordMatch() {}, async dismiss() {},
    async getMatchState() { return read('matchState', {passed: [], notified: []}); },
    async saveMatchState(s) { write('matchState', s); },
    async getLearning() { return read('learning', {boost: {dream: 0, home: 0, faith: 0, talk: 0}, log: []}); },
    async saveLearning(l) { write('learning', l); },
    // chat
    async listConversations() { return read('conversations', {}); },
    async saveConversation(c) { const all = read('conversations', {}); all[c.id] = c; write('conversations', all); return c; },
    async sendMessage() { return {ok: true}; },
    async endConversation() { return true; },
    subscribeMessages() { return () => {}; },
    subscribeChat() { return () => {}; },
    // safety
    async getSettings() { return {paused: false, focus: false, notify: true, digest: true, view: 'deck', blocked: [], ...read('settings', {})}; },
    async saveSettings(s) { write('settings', s); },
    async report(partnerId, data) { return push('feedback', {id: 'r' + Date.now(), type: 'report', data: {partnerId, ...data}, createdAt: now()}); },
    // updates
    async listNotifications() { return read('notifications', []); },
    async addNotification(n) { return push('notifications', {id: 'n' + Date.now() + Math.random().toString(36).slice(2, 5), read: false, at: now(), ...n}, 100); },
    async markNotificationsRead() { write('notifications', read('notifications', []).map(n => ({...n, read: true}))); },
    // pilot
    async addFeedback(type, data) { return push('feedback', {id: 'f' + Date.now(), type, data, createdAt: now()}); },
    async listFeedback() { return read('feedback', []); },
    async track(name, data = {}) { push('events', {name, data, at: now()}, 1000); },
    async adminStats() {
      const ev = read('events', []), fb = read('feedback', []), conv = read('conversations', {});
      const count = n => ev.filter(e => e.name === n).length;
      return {
        mode: 'local', signups: count('signup'), verified: count('verified'), quizComplete: count('quiz_complete'),
        matchesShown: ev.filter(e => e.name === 'matches_shown').reduce((s, e) => s + (e.data.n || 0), 0),
        chatsStarted: count('chat_started'), messages: count('message_sent'), chatsEnded: count('chat_ended'),
        passes: count('pass'), blocks: count('block'), reports: fb.filter(f => f.type === 'report'),
        feedback: fb.filter(f => f.type === 'pilot'), closures: fb.filter(f => f.type === 'chat_end' || f.type === 'pass'),
        activeConversations: Object.values(conv).filter(c => !c.ended).length
      };
    },
    // account
    async exportAll() { const o = {app: 'kesher', mode: 'local', exportedAt: now()}; KEYS.filter(k => k !== 'draft').forEach(k => { o[k] = read(k); }); return o; },
    async deleteAll() { try { Object.keys(localStorage).filter(k => k.startsWith('kesher')).forEach(k => localStorage.removeItem(k)); } catch (e) {} },
    async clearDevice() { try { Object.keys(localStorage).filter(k => k.startsWith('kesher')).forEach(k => localStorage.removeItem(k)); } catch (e) {} },
    async syncPending() { return true; }
  };
}

// =============================== Cloud (Supabase) =======================
function createCloudAdapter(cfg) {
  const sb = window.supabase.createClient(cfg.url, cfg.anonKey, {auth: {persistSession: true, autoRefreshToken: true, detectSessionInUrl: true}});
  const local = createLocalAdapter();
  const isDemo = id => String(id).startsWith('demo-');
  const matchIds = {};                       // partnerId → match uuid
  const pending = new Map();                 // פעולות שנכשלו, לניסיון חוזר
  let uid = null, email = null;
  sb.auth.onAuthStateChange((_e, s) => { uid = s?.user?.id || null; email = s?.user?.email || null; });
  const me = async () => { if (uid) return uid; const {data} = await sb.auth.getSession(); uid = data.session?.user?.id || null; email = data.session?.user?.email || null; return uid; };
  const pair = (a, b) => [a, b].sort();
  // מריץ פעולה מול הענן. בכשל: שומר לניסיון חוזר ומודיע לממשק, בלי לזרוק.
  async function run(key, fn) {
    try { const r = await fn(); if (r && r.error) throw r.error; pending.delete(key); return r ?? true; }
    catch (e) { console.warn('[kesher cloud]', key, e); if (key) pending.set(key, fn); emit(heError(e), !!key); return null; }
  }
  const authResult = (error, extra = {}) => error ? {ok: false, error: heError(error)} : {ok: true, ...extra};

  // ---- המרות בין סכמת הענן לסכמת האפליקציה ----
  // מוצא נשלח לשרת רק אם המשתמש בחר להציג אותו. אחרת הוא נשאר במכשיר בלבד.
  const publicDetails = d => { if (!d) return null; const {originVisible, ...rest} = d; if (!originVisible) delete rest.origin; return rest; };
  const toRow = (u, id) => ({id, first_name: u.name, age: u.age, gender: u.g, seeking: u.seek, region: u.region,
    intent_declared: !!u.consents?.intent, honesty_declared: !!u.consents?.honesty, verified: true,
    intent_verified: !!u.intentVerified, consents: u.consents || null, details: publicDetails(u.details),
    photos: (u.photos || []).filter(x => /^https?:/.test(x))});
  const fromRow = r => ({photos: r.photos || [], id: r.id, name: r.first_name, age: r.age, g: r.gender, seek: r.seeking, region: r.region, verified: r.verified, cloudDetails: r.details || null,
    intentVerified: r.intent_verified, consents: r.consents || {intent: r.intent_declared, honesty: r.honesty_declared, terms: true, sensitive: true}});
  const toCandidate = (r, v) => ({
    id: r.id, n: r.first_name, g: r.gender, age: r.age, c: r.region, job: '', hue: [...r.first_name].reduce((s, ch) => s + ch.charCodeAt(0), 0) * 37 % 360,
    a: v.answers.a, dt: v.dream_text || K.DREAMS[v.answers.a[0]], vis: K.HOME_LIFE[v.answers.a[2]] + '.', shab: '',
    verified: r.verified, intentVerified: r.intent_verified, demo: false, region: r.region, d: r.details || {}, photos: r.photos || []
  });
  const tags = a => ({
    value_tags: [...new Set(a.a[1].map(x => K.VALUE_THEMES[x]))],
    dream_tags: [...new Set([...K.DREAM_THEMES[a.a[0]], ...(K.engine ? K.engine.scanText(a.dreamText) : [])])]
  });
  async function matchRow(partnerId, create) {
    const u = await me(); if (!u || isDemo(partnerId)) return null;
    const [a, b] = pair(u, partnerId);
    const {data, error} = await sb.from('matches').select('id,status').eq('user_a', a).eq('user_b', b).maybeSingle();
    if (error) throw error;
    if (data) { matchIds[partnerId] = data.id; return data; }
    if (!create) return null;
    const ins = await sb.from('matches').insert({user_a: a, user_b: b, created_by: u, status: 'pending', ...create}).select('id,status').single();
    if (ins.error) throw ins.error;
    matchIds[partnerId] = ins.data.id; return ins.data;
  }

  return {
    ...local,
    mode: 'cloud',
    // ---------- auth ----------
    async getSession() { const u = await me(); return u ? {userId: u, email} : null; },
    async sendCode(addr) {
      const {error} = await sb.auth.signInWithOtp({email: addr, options: {shouldCreateUser: true, emailRedirectTo: location.origin + location.pathname}});
      return authResult(error, {sent: true});
    },
    async verifyCode(addr, code) {
      const {data, error} = await sb.auth.verifyOtp({email: addr, token: String(code).trim(), type: 'email'});
      if (!error) { uid = data.user?.id || null; email = data.user?.email || addr; }
      return authResult(error);
    },
    async signUpPassword(addr, pw) {
      const {data, error} = await sb.auth.signUp({email: addr, password: pw, options: {emailRedirectTo: location.origin + location.pathname}});
      if (!error && data.session) { uid = data.user.id; email = addr; }
      return authResult(error, {needsConfirm: !error && !data.session});
    },
    async signInPassword(addr, pw) {
      const {data, error} = await sb.auth.signInWithPassword({email: addr, password: pw});
      if (!error) { uid = data.user.id; email = addr; }
      return authResult(error);
    },
    async signOut() { await sb.auth.signOut(); uid = null; email = null; },

    // ---------- profile ----------
    async getUser() {
      const l = await local.getUser(), u = await me();
      if (!u) return l;
      const r = await run(null, () => sb.from('profiles').select('*').eq('id', u).maybeSingle());
      if (!r?.data) return l ? {...l, id: u, email} : null;   // מחובר, אבל עוד אין פרופיל בענן (באמצע הרשמה)
      const base = l?.id === u ? l : {}, fr = fromRow(r.data);
      const v = {...base, ...fr, email, photos: (fr.photos && fr.photos.length) ? fr.photos : base.photos, details: base.details || (fr.cloudDetails ? {...fr.cloudDetails, originVisible: fr.cloudDetails.origin != null} : undefined)};
      delete v.cloudDetails;
      await local.saveUser(v); return v;
    },
    async saveUser(u) {
      const id = await me();
      const saved = await local.saveUser(id ? {...u, id, email: email || u.email, verified: true} : u);
      if (id && saved.name && saved.g) await run('profile', () => sb.from('profiles').upsert(toRow(saved, id)));
      return saved;
    },
    async getAnswers() {
      const u = await me(); if (!u) return local.getAnswers();
      const r = await run(null, () => sb.from('vision_answers').select('answers,dream_text').eq('user_id', u).maybeSingle());
      if (!r?.data) return local.getAnswers();
      const v = {a: r.data.answers.a, dreamText: r.data.dream_text || ''};
      await local.saveAnswers(v); return v;
    },
    async saveAnswers(a) {
      const v = await local.saveAnswers(a), u = await me();
      if (u) await run('answers', () => sb.from('vision_answers').upsert({user_id: u, answers: {a: a.a}, dream_text: a.dreamText || null, ...tags(a)}));
      return v;
    },

    async uploadPhoto(blob) {
      const u = await me(); if (!u) return local.uploadPhoto(blob);
      const path = `${u}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
      const {error} = await sb.storage.from('photos').upload(path, blob, {contentType: 'image/jpeg', upsert: false});
      if (error) { emit(heError(error), false); return null; }
      return sb.storage.from('photos').getPublicUrl(path).data.publicUrl;
    },
    async removePhoto(url) {
      const i = String(url || '').indexOf('/photos/'); if (i < 0) return true;
      const path = decodeURIComponent(url.slice(i + 8).split('?')[0]);
      await run(null, () => sb.storage.from('photos').remove([path])); return true;
    },
    async getPrefs() {
      const l = await local.getPrefs(), u = await me(); if (!u) return l;
      const r = await run(null, () => sb.from('user_prefs').select('prefs').eq('user_id', u).maybeSingle());
      return r?.data?.prefs || l;
    },
    async savePrefs(p) { await local.savePrefs(p); const u = await me(); if (u) await run('prefs', () => sb.from('user_prefs').upsert({user_id: u, prefs: p, updated_at: now()})); },

    // ---------- matching ----------
    async listCandidates(user) {
      const demo = cfg.includeDemoProfiles ? K.PROFILES.filter(p => p.g === user.seek) : [];
      const u = await me(); if (!u) return demo;
      const pr = await run(null, () => sb.from('profiles').select('id,first_name,age,gender,seeking,region,verified,intent_verified,details,photos')
        .eq('gender', user.seek).eq('seeking', user.g).neq('id', u).limit(1000));
      if (!pr?.data?.length) return demo;
      const ids = pr.data.map(r => r.id);
      const va = await run(null, () => sb.from('vision_answers').select('user_id,answers,dream_text').in('user_id', ids));
      const byUser = Object.fromEntries((va?.data || []).map(v => [v.user_id, v]));
      const real = pr.data.filter(r => byUser[r.id]?.answers?.a?.length === 7).map(r => toCandidate(r, byUser[r.id]));
      return real.concat(demo);
    },
    async recordMatch(partnerId, m, reasons) {
      if (isDemo(partnerId)) return;
      await run('match-' + partnerId, () => matchRow(partnerId, {score: m.pct,
        axes: {dream: m.axes[0], values: m.axes[1], home: m.axes[2], life: m.axes[3]}, reasons}));
    },
    async dismiss(partnerId) {
      if (isDemo(partnerId)) return;
      const u = await me();
      await run('dismiss-' + partnerId, async () => { const r = await matchRow(partnerId, {status: 'dismissed'});
        return sb.from('matches').update({status: 'dismissed', dismissed_by: u}).eq('id', r.id); });
    },

    // ---------- chat ----------
    async listConversations() {
      const loc = await local.listConversations(), u = await me();
      if (!u) return loc;
      const ms = await run(null, () => sb.from('matches').select('id,user_a,user_b,status').or(`user_a.eq.${u},user_b.eq.${u}`).in('status', ['active_chat', 'closed_respectfully']));
      if (!ms?.data?.length) return loc;
      const partnerOf = m => m.user_a === u ? m.user_b : m.user_a;
      ms.data.forEach(m => { matchIds[partnerOf(m)] = m.id; });
      const pids = ms.data.map(partnerOf);
      const [pr, va, msg] = await Promise.all([
        run(null, () => sb.from('profiles').select('id,first_name,age,gender,seeking,region,verified,intent_verified,details,photos').in('id', pids)),
        run(null, () => sb.from('vision_answers').select('user_id,answers,dream_text').in('user_id', pids)),
        run(null, () => sb.from('messages').select('id,match_id,sender_id,body,created_at').in('match_id', ms.data.map(m => m.id)).order('created_at'))]);
      const vBy = Object.fromEntries((va?.data || []).map(v => [v.user_id, v]));
      const out = {...loc};
      for (const m of ms.data) {
        const pid = partnerOf(m), row = pr?.data?.find(r => r.id === pid);
        if (!row || !vBy[pid]) continue;
        const prev = loc[pid] || {id: pid, startedAt: now(), used: [], sugg: 0, ackRules: false, msgs: []};
        const cloudMsgs = (msg?.data || []).filter(x => x.match_id === m.id)
          .map(x => ({id: x.id, from: x.sender_id === u ? 'me' : 'them', text: x.body, at: x.created_at}));
        const sys = prev.msgs.filter(x => x.from === 'sys');
        const newThem = cloudMsgs.filter(x => x.from === 'them' && !prev.msgs.some(y => y.id === x.id)).length;
        out[pid] = {...prev, matchId: m.id, partner: toCandidate(row, vBy[pid]), ended: m.status === 'closed_respectfully',
          unread: prev.unread || newThem > 0, msgs: [...sys, ...cloudMsgs].sort((a, b) => a.at.localeCompare(b.at))};
        await local.saveConversation(out[pid]);
      }
      return out;
    },
    async sendMessage(partnerId, text) {
      if (isDemo(partnerId)) return {ok: true};
      const u = await me();
      const r = await run(null, async () => {
        const m = await matchRow(partnerId, {status: 'active_chat'});
        if (m.status === 'pending' || m.status === 'dismissed') await sb.from('matches').update({status: 'active_chat'}).eq('id', m.id);
        return sb.from('messages').insert({match_id: m.id, sender_id: u, body: text}).select('id,created_at').single();
      });
      return r?.data ? {ok: true, id: r.data.id, at: r.data.created_at} : {ok: false};
    },
    async endConversation(partnerId) {
      if (isDemo(partnerId)) return true;
      const u = await me();
      return !!await run('end-' + partnerId, async () => { const m = await matchRow(partnerId);
        return m && sb.from('matches').update({status: 'closed_respectfully', closed_by: u}).eq('id', m.id); });
    },
    // האזנה כללית: כל הודעה חדשה בהתאמות שלי (RLS מסנן), ושינויי סטטוס של התאמות
    subscribeMessages(onMessage, onMatch) {
      let ch = null;
      me().then(u => {
        if (!u) return;
        ch = sb.channel('kesher-inbox')
          .on('postgres_changes', {event: 'INSERT', schema: 'public', table: 'messages'}, async ({new: x}) => {
            if (x.sender_id === u) return;
            let pid = Object.keys(matchIds).find(k => matchIds[k] === x.match_id);
            if (!pid) { const {data} = await sb.from('matches').select('user_a,user_b').eq('id', x.match_id).maybeSingle(); if (!data) return; pid = data.user_a === u ? data.user_b : data.user_a; matchIds[pid] = x.match_id; }
            onMessage(pid, {id: x.id, from: 'them', text: x.body, at: x.created_at});
          })
          .on('postgres_changes', {event: 'UPDATE', schema: 'public', table: 'matches'}, ({new: m}) => {
            if (![m.user_a, m.user_b].includes(u) || !onMatch) return;
            onMatch(m.user_a === u ? m.user_b : m.user_a, m.status);
          })
          .subscribe(status => { if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') emit('החיבור להודעות חיות נקטע. ההודעות יופיעו כשהחיבור יחזור.', false); });
      });
      return () => { if (ch) sb.removeChannel(ch); };
    },
    // האזנה ממוקדת לשיחה הפעילה (match_id אחד)
    subscribeChat(partnerId, onMessage) {
      if (isDemo(partnerId)) return () => {};
      let ch = null, closed = false;
      (async () => {
        const u = await me(); if (!u) return;
        const mid = matchIds[partnerId] || (await matchRow(partnerId).catch(() => null))?.id;
        if (!mid || closed) return;
        ch = sb.channel('chat-' + mid).on('postgres_changes', {event: 'INSERT', schema: 'public', table: 'messages', filter: `match_id=eq.${mid}`},
          ({new: x}) => { if (x.sender_id !== u) onMessage(partnerId, {id: x.id, from: 'them', text: x.body, at: x.created_at}); }).subscribe();
      })();
      return () => { closed = true; if (ch) sb.removeChannel(ch); };
    },

    // ---------- safety ----------
    async getSettings() {
      const s = await local.getSettings(), u = await me(); if (!u) return s;
      const r = await run(null, () => sb.from('profiles').select('paused,focus_mode').eq('id', u).maybeSingle());
      return r?.data ? {...s, paused: r.data.paused, focus: r.data.focus_mode} : s;
    },
    async saveSettings(s) {
      await local.saveSettings(s); const u = await me();
      if (u) await run('settings', () => sb.from('profiles').update({paused: !!s.paused, focus_mode: !!s.focus}).eq('id', u));
    },
    async report(partnerId, data) {
      await local.report(partnerId, data); const u = await me();
      if (!u || isDemo(partnerId)) return;
      await run('report-' + partnerId, () => sb.from('reports').insert({reporter: u, reported: partnerId, reason: data.reason, note: data.note, transcript: data.transcript}));
      if (data.block) await run('block-' + partnerId, () => sb.from('blocks').upsert({blocker: u, blocked: partnerId}));
    },

    // ---------- pilot ----------
    async addFeedback(type, data) {
      const e = await local.addFeedback(type, data), u = await me();
      if (type === 'pilot') await run('fb-' + e.id, () => sb.from('pilot_feedback').insert({user_id: u, liked: data.liked || null, unclear: data.unclear || null, rating: data.rating}));
      else if (u) sb.from('events').insert({user_id: u, name: type === 'chat_end' ? 'chat_ended' : type, data}).then(() => {}, () => {});
      return e;
    },
    async track(name, data = {}) { local.track(name, data); const u = await me(); if (u) sb.from('events').insert({user_id: u, name, data}).then(() => {}, () => {}); },
    async adminStats() {
      const {data, error} = await sb.rpc('admin_stats');
      if (error) return {...(await local.adminStats()), cloudError: 'כדי לראות את נתוני כל הנסיינים, הוסף/י את המשתמש שלך לטבלת admins (הוראה בסוף supabase_schema.sql). כרגע מוצגים נתוני המכשיר.'};
      return {...data, mode: 'cloud'};
    },

    // ---------- account ----------
    async exportAll() {
      const o = await local.exportAll(), u = await me(); o.mode = 'cloud';
      if (u) {
        const [p, v, m] = await Promise.all([sb.from('profiles').select('*').eq('id', u).maybeSingle(), sb.from('vision_answers').select('*').eq('user_id', u).maybeSingle(),
          sb.from('matches').select('*').or(`user_a.eq.${u},user_b.eq.${u}`)]);
        o.cloud = {profile: p.data, vision_answers: v.data, matches: m.data};
      }
      return o;
    },
    async deleteAll() {
      const u = await me();
      if (u) { const r = await run(null, () => sb.rpc('delete_my_account')); if (!r) return false; }
      await local.deleteAll(); await sb.auth.signOut(); uid = null; return true;
    },
    async syncPending() {
      const jobs = [...pending.entries()]; let ok = true;
      for (const [key, fn] of jobs) ok = !!(await run(key, fn)) && ok;
      return ok;
    }
  };
}

// =============================== בחירת מצב ============================
async function loadSupabase() {
  if (window.supabase?.createClient) return true;
  return new Promise(res => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js';
    s.onload = () => res(!!window.supabase?.createClient); s.onerror = () => res(false);
    document.head.appendChild(s);
    setTimeout(() => res(!!window.supabase?.createClient), 8000);
  });
}
window.createStorageService = async function () {
  const cfg = window.SUPABASE_CONFIG || {};
  if (cfg.isCloudEnabled) {
    if (await loadSupabase()) {
      try { return createCloudAdapter(cfg); } catch (e) { console.warn('Cloud adapter failed, using local pilot mode', e); }
    }
    setTimeout(() => emit('לא הצלחנו להתחבר לשרת. האפליקציה עובדת כרגע במצב פיילוט מקומי.', false), 500);
  }
  return createLocalAdapter();
};
window.KesherErrors = {heError};
})();
