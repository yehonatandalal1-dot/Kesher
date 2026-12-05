/* קשר – הגדרות
   ------------------------------------------------------------------
   חיבור ל-Supabase, בשתי דרכים (מספיקה אחת):
     א. Vercel → Settings → Environment Variables: SUPABASE_URL ו-SUPABASE_ANON_KEY
        (נטענים דרך api/config.js, בלי לגעת בקוד).
     ב. הגדרה מהירה: למלא את url ו-anonKey כאן למטה.
   כשאין פרטים תקינים, isCloudEnabled = false והאפליקציה עובדת במצב פיילוט מקומי, בשקט.
   anonKey הוא המפתח הציבורי (anon / publishable). לעולם לא service_role.
   ------------------------------------------------------------------ */
window.SUPABASE_CONFIG = {
  url: (window.SUPABASE_ENV && window.SUPABASE_ENV.url) || '',        // למשל: 'https://abcd1234.supabase.co'
  anonKey: (window.SUPABASE_ENV && window.SUPABASE_ENV.anonKey) || '',
  includeDemoProfiles: true   // בפיילוט: להציג גם פרופילי הדגמה (מסומנים) עד שיש מספיק משתמשים אמיתיים
};

window.SUPABASE_CONFIG.isCloudEnabled = (() => {
  const {url, anonKey} = window.SUPABASE_CONFIG;
  const urlOk = /^https:\/\/[a-z0-9-]+\.supabase\.(co|in)\/?$/i.test(url) || /^https:\/\/[^\s/]+\/?$/i.test(url) && !url.includes('xxxx');
  const keyOk = typeof anonKey === 'string' && (/^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(anonKey) || /^sb_publishable_[\w-]{10,}$/.test(anonKey));
  return !!(urlOk && keyOk);
})();

window.KESHER_CONFIG = {
  // סיסמת פיילוט למסך המייסד במצב מקומי. זו לא אבטחה אמיתית.
  // במצב ענן, נתוני הניהול מוגנים ב-RLS: רק מי שבטבלת admins רואה אותם.
  adminPassword: 'kesher-pilot',
  minMatch: 75,   // סף התאמה כולל (%)
  coreMin: 65,    // סף קווי יסוד: חלום, ערכים, בית, אמונה (%)
  show: 3,        // כמה התאמות מוצגות בבת אחת
  pace: 3         // כמה הודעות רצופות לפני שמחכים לתשובה
};
