/* קשר – מנוע ההתאמה
   ------------------------------------------------------------------
   1. ציון לכל שאלה (0–1), כפול משקל: 3,3,3,3,2,2,1.
   2. שכבה סמנטית: זיהוי אשכולות (משפחה, מסורת, יזמות, שקט, אמונה, נתינה, צמיחה, שמחה)
      מתוך התשובות ומתוך הטקסט החופשי של "החלום הגדול", כולל מילים נרדפות ושורשים.
   3. למידה אישית: סיבות "לא מדויק לי" / "סיום בכבוד" מגדילות את משקל הציר הרלוונטי (עד פי 2).
   4. סף כולל + סף קווי יסוד (חלום, ערכים, בית, אמונה).
   ------------------------------------------------------------------ */
K.engine = (() => {
const {QS, DREAMS, VALUES, THEMES, DREAM_THEMES, VALUE_THEMES, HOME_THEMES, RELATED, HOME_LIFE} = K;
const HE = (p, f, m) => p.g === 'f' ? f : m;
const inter = (A, B) => [...A].filter(x => B.has(x));

// ---------- זיהוי אשכולות בטקסט ----------
function scanText(text) {
  const t = ' ' + String(text || '').replace(/[^֐-׿a-zA-Z\s]/g, ' ') + ' ';
  return new Set(Object.keys(THEMES).filter(k => THEMES[k].words.some(w => t.includes(w))));
}
const dreamThemes = (a, text) => new Set([...DREAM_THEMES[a[0]], ...scanText(text)]);
function lifeThemes(a, text) {
  const s = new Set([...DREAM_THEMES[a[0]], ...HOME_THEMES[a[2]], ...scanText(text)]);
  a[1].forEach(v => VALUE_THEMES[v] !== 'trust' && s.add(VALUE_THEMES[v]));
  if (a[3] <= 1) s.add('faith');
  return s;
}

// ---------- משקלות עם למידה ----------
const BOOST_KEY = {dream: 'dream', home: 'home', faith: 'faith', talk: 'talk', pace: 'talk'};
function weight(i, learn) {
  const q = QS[i], b = learn?.boost?.[BOOST_KEY[q.k]] || 0;
  return q.w * Math.min(2, 1 + .25 * b);
}

// ---------- ציון לשאלה ----------
function qScore(i, me, p) {
  const q = QS[i], mine = me.a[i], hers = p.a[i];
  if (q.k === 'dream') {
    let st = mine === hers ? 1 : RELATED.some(([x, y]) => (x === mine && y === hers) || (y === mine && x === hers)) ? .55 : .25;
    const A = dreamThemes(me.a, me.dreamText), B = dreamThemes(p.a, p.dt);
    const ov = inter(A, B).length / Math.max(1, Math.min(A.size, B.size));
    const sem = ov >= 1 ? .9 : ov >= .5 ? .7 : ov > 0 ? .5 : 0;
    return Math.max(st, sem);
  }
  if (q.type === 'three') {
    const n = mine.filter(x => hers.includes(x)).length;
    if (n === 3) return 1;
    const base = [0, .45, .8][n];
    const cm = new Set(mine.map(x => VALUE_THEMES[x])), ch = new Set(hers.map(x => VALUE_THEMES[x]));
    return Math.max(base, Math.min(.85, inter(cm, ch).length / 3 * .9));   // ערכים שונים מאותו אשכול (כנות/נאמנות/כבוד) נחשבים קרובים
  }
  if (mine === hers) return 1;
  if (q.ord) { const d = Math.abs(mine - hers); return d === 1 ? .55 : d === 2 ? .15 : 0; }
  return .45;
}

// ---------- התאמה מלאה ----------
function match(me, p, learn) {
  let tot = 0, got = 0, cT = 0, cG = 0; const parts = [];
  QS.forEach((q, i) => {
    const s = qScore(i, me, p), w = weight(i, learn);
    tot += w; got += w * s;
    if (i < 4) { cT += w; cG += w * s; }
    parts.push({i, s, pts: w * s});
  });
  const life = Math.round((parts[4].s * 2 + parts[5].s * 2 + parts[6].s) / 5 * 100);
  const shared = inter(lifeThemes(me.a, me.dreamText), lifeThemes(p.a, p.dt + ' ' + p.vis));
  return {
    pct: Math.round(got / tot * 100), core: Math.round(cG / cT * 100),
    axes: [Math.round(parts[0].s * 100), Math.round(parts[1].s * 100), Math.round(parts[2].s * 100), life],
    parts: [...parts].sort((a, b) => b.pts - a.pts), themes: shared.map(k => THEMES[k].label)
  };
}
const AXES = ['חלום משותף', 'ערכי יסוד', 'חזון לבית', 'תקשורת וקצב חיים'];

// ---------- 3 נקודות חיבור ----------
function reasons(me, p, m) {
  const out = [];
  for (const {i, s} of m.parts) {
    if (out.length >= 3 || s < .5) break;
    const q = QS[i], mine = me.a[i], hers = p.a[i];
    if (q.type === 'three') {
      const both = mine.filter(x => hers.includes(x)).map(x => VALUES[x]);
      out.push(both.length > 1 ? `<b>${q.s}:</b> שניכם לא מוותרים על ${both.join(' ועל ')}`
        : both.length ? `<b>${q.s}:</b> לשניכם ${both[0]} הוא ערך שאין עליו פשרות` : `<b>${q.s}:</b> ערכים שונים מאותה משפחה: אמון, כבוד וכנות`);
    } else if (q.k === 'dream' && mine !== hers) {
      out.push(`<b>${q.s}:</b> ${m.themes.length ? 'החלומות שלכם נוגעים באותו מקום: ' + m.themes.slice(0, 2).join(' ו') : 'חלומות שונים שמשלימים זה את זה'}`);
    } else if (s === 1) {
      const L = {dream: `שניכם חולמים על ${DREAMS[hers]}`, home: `אותו חזון לבית: ${q.o[hers]}`, faith: `מקום דומה לאמונה בחיים: ${q.o[hers]}`,
        talk: `אותה דרך מול אתגר: ${q.o[hers]}`, pace: `אותו איזון בחיים: ${q.o[hers]}`, feel: `שניכם רוצים להרגיש בבית: ${q.o[hers]}`};
      out.push(`<b>${q.s}:</b> ${L[q.k]}`);
    } else {
      out.push(`<b>${q.s}:</b> מקומות קרובים מאוד. אצלך ${q.o[mine]}, ${HE(p, 'ואצלה', 'ואצלו')} ${q.o[hers]}`);
    }
  }
  return out;
}

// ---------- הסבר אנושי: למה יש כאן פוטנציאל ----------
function explain(me, p, m) {
  const lead = m.pct >= 90 ? 'יש כאן בסיס חזק במיוחד.' : m.pct >= 82 ? 'יש כאן בסיס חזק.' : 'יש כאן בסיס טוב לשיחה אמיתית.';
  const words = ['חלום שמושך לאותו כיוון', 'ערכי יסוד משותפים', 'אותה תמונה של בית', 'קצב חיים ודרך תקשורת דומים'];
  const top = m.axes.map((v, i) => ({v, i})).sort((a, b) => b.v - a.v).slice(0, 2).map(x => words[x.i]);
  const th = m.themes.filter(Boolean).slice(0, 2);
  return `${lead} ${th.length ? `שניכם מונעים מ${th.join(' ומ')}, ` : ''}והחיבור נשען בעיקר על ${top[0]} ועל ${top[1]}. כשהבסיס הוא חזון ולא רק כימיה ראשונית, יש על מה לבנות.`;
}

// ---------- "איך ייראו החיים המשותפים שלכם" ----------
function sharedLife(me, p, userG) {
  const U = (m_, f) => userG === 'f' ? f : m_;
  const [md, hd] = [me.a[0], p.a[0]], out = [];
  out.push(md === hd ? `החלום המשותף שלכם, ${DREAMS[md]}, יהיה המנוע של הבית.`
    : `החלום ${HE(p, 'שלה', 'שלו')}, ${DREAMS[hd]}, והחלום שלך, ${DREAMS[md]}, יכולים להשלים זה את זה: אחד נותן כיוון, השני נותן כוח.`);
  const [mh, hh] = [me.a[2], p.a[2]];
  out.push(mh === hh ? `בשגרה: ${HOME_LIFE[mh]}.`
    : Math.abs(mh - hh) === 1 ? `בשגרה, נקודת המפגש הטבעית שלכם: ${HOME_LIFE[Math.min(mh, hh)]}, עם מקום לשיחה על הפרטים.`
    : `בשגרה תצטרכו לדבר: אצלך ${HOME_LIFE[mh]}, ${HE(p, 'ואצלה', 'ואצלו')} ${HOME_LIFE[hh]}.`);
  const vals = me.a[1].filter(x => p.a[1].includes(x)).map(x => VALUES[x]);
  if (vals.length) out.push(`ובתוך כל זה: ${vals.join(', ')}, כערכים שאף אחד מכם לא מוותר עליהם.`);
  const [mt, ht] = [me.a[4], p.a[4]];
  out.push(mt === ht ? `וכשיהיה קשה, שניכם תבחרו ${QS[4].o[mt].replace(/^ל/, 'ל')}.`
    : `וכשיהיה קשה: ${U('אתה מעדיף', 'את מעדיפה')} ${QS[4].o[mt]}, ${HE(p, 'והיא מעדיפה', 'והוא מעדיף')} ${QS[4].o[ht]}. כדאי לדבר על זה מוקדם.`);
  const FEEL = ['מקום של שקט ושלווה', 'מקום של שמחה וחום', 'מקום שמקשיבים בו ומבינים', 'מקום של שותפות אמיתית לדרך'];
  if (me.a[6] === p.a[6]) out.push(`ובסוף כל יום, הבית ירגיש כמו ${FEEL[me.a[6]]}.`);
  return out.join(' ');
}

// ---------- מה שונה בקווי היסוד ----------
function gaps(me, p, m) {
  const txt = (i, v) => QS[i].type === 'three' ? v.map(x => VALUES[x]).join(' · ') : QS[i].o[v];
  return m.parts.filter(x => x.i < 4 && x.s < .55).sort((a, b) => a.i - b.i).map(({i}) => ({i, mine: txt(i, me.a[i]), theirs: txt(i, p.a[i])}));
}

// ---------- שאלות פתיחה ----------
function openers(me, p) {
  const out = [];
  out.push(me.a[0] === p.a[0] ? `ראיתי ששנינו חולמים על ${DREAMS[p.a[0]]}. מה הרגע שבו הבנת שזה החלום שלך?` : 'החלום שלך נגע בי. מה הצעד הראשון שעשית בדרך אליו?');
  me.a[1].filter(x => p.a[1].includes(x)).forEach(x => out.push(`${VALUES[x]} הוא ערך ששנינו לא מוותרים עליו. איך הוא נראה אצלך ביום-יום?`));
  out.push(`איך נראית בעינייך שבת טובה בבית ${HE(p, 'שתבני', 'שתבנה')}?`);
  if (me.a[3] === p.a[3]) out.push('איפה האמונה הכי נוכחת אצלך: ברגעים הגדולים או דווקא בקטנים?');
  if (me.a[4] === p.a[4]) out.push(`ראיתי שגם ${HE(p, 'את בוחרת', 'אתה בוחר')} "${QS[4].o[p.a[4]]}" כשקשה. מאיפה זה מגיע אצלך?`);
  out.push('מה הדבר הקטן שגורם לך להרגיש בבית?', 'איך נראה אצלך יום טוב באמת, מהבוקר עד הערב?', 'מה למדת בבית שגדלת בו שהכי חשוב לך להמשיך?');
  return out;
}

// ---------- בדיקות תקינות (שדרוג 3) ----------
const MASH = ['שדגכ', 'דגכע', 'asdf', 'qwer', 'zxcv', 'ףךלח', 'קראט', 'jkl;', 'hjkl'];
const quality = {
  name(t) {
    t = String(t || '').trim();
    if (!/^[א-תa-zA-Z][א-תa-zA-Z\s'׳"-]{1,19}$/.test(t)) return 'שם פרטי באותיות בלבד, 2 עד 20 תווים';
    if (/(.)\1{2,}/.test(t) || MASH.some(m => t.toLowerCase().includes(m))) return 'השם נראה לא אמיתי';
    return '';
  },
  text(t, {min = 12, words = 3} = {}) {
    t = String(t || '').trim();
    if (!t) return '';
    const letters = (t.match(/[א-תa-zA-Z]/g) || []).length, chars = t.replace(/\s/g, '').length;
    if (t.length < min) return 'קצת יותר מזה, כדי שההתאמות יבינו אותך';
    if (t.split(/\s+/).filter(w => w.length > 1).length < words) return 'כמה מילים נוספות, במשפט אמיתי';
    if (/(.)\1{3,}/.test(t)) return 'נראה כמו תווים חוזרים. כדאי לנסח מחדש';
    if (letters / Math.max(1, chars) < .7) return 'יותר מילים ופחות סימנים';
    if (new Set(t.replace(/\s/g, '')).size < 6) return 'הטקסט נראה לא רציני. כדאי לנסח מחדש';
    if (MASH.some(m => t.toLowerCase().includes(m)) || t.split(/\s+/).some(w => w.length > 18)) return 'הטקסט נראה כמו הקלדה אקראית';
    return '';
  }
};

// ---------- סינון הודעות בצד לקוח (שדרוג 6) ----------
const BAD = ['זונה', 'שרמוט', 'מטומטם', 'מטומטמת', 'אידיוט', 'דביל', 'מפגר', 'מפגרת', 'חרא', 'כוס א', 'זין', 'סקס', 'עירום', 'תמונה בלי', 'לך תמות', 'תמותי', 'סתום', 'סתמי'];
const SPAM = [/https?:\/\//i, /www\./i, /\b[a-z0-9-]+\.(com|co\.il|net|io|ly)\b/i, /ביטקוין|קריפטו|השקעה בטוחה|הלוואה|העבר(ה|י|ו)? (לי )?כסף|ביט ל|פייבוקס/, /(\d[\s-]?){9,}/];
function checkMessage(text, history = []) {
  const t = text.trim(), low = t.toLowerCase();
  if (BAD.some(w => low.includes(w))) return 'ההודעה כוללת ביטוי פוגעני. כאן מדברים בכבוד, נסח/י מחדש.';
  if (SPAM.some(r => r.test(t))) return 'קישורים, מספרי טלפון ובקשות כספיות לא נשלחים בשלב הזה, כדי לשמור על כולם. אפשר להחליף פרטים כשיש אמון הדדי.';
  if (/(.)\1{5,}/.test(t)) return 'ההודעה נראית כמו ספאם. נסח/י אותה מחדש.';
  if (history.filter(m => m.from === 'me').slice(-3).some(m => m.text.trim() === t)) return 'ההודעה הזו כבר נשלחה.';
  return '';
}

return {match, reasons, explain, sharedLife, gaps, openers, quality, checkMessage, AXES, weight, scanText};
})();
function playClickSound(soundUrl = '/sounds/click.mp3') {
  const audio = new Audio(soundUrl);
  audio.volume = 0.7;
  audio.currentTime = 0;
  audio.play().catch(() => {});
}

document.addEventListener('click', (event) => {
  const btn = event.target.closest('button, [role="button"], .btn');
  if (btn) {
    playClickSound('/sounds/click.mp3');
  }
});
