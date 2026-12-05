/* קשר – הגדרות
   ------------------------------------------------------------------
   חיבור ל-Supabase: ממלאים את url ו-anonKey כאן למטה (Supabase → Project Settings → API).
   (אפשר לשלוח אותם ל-Claude, והוא יחזיר קובץ config.js מוכן להעלאה.)
   כשאין פרטים תקינים, isCloudEnabled = false והאפליקציה עובדת במצב פיילוט מקומי, בשקט.
   anonKey הוא המפתח הציבורי (anon / publishable). לעולם לא service_role.
   ------------------------------------------------------------------ */
window.SUPABASE_CONFIG = {
  url: (window.SUPABASE_ENV && window.SUPABASE_ENV.url) || 'https://khpxlmlxnosgqxoydlmp.supabase.co',
  anonKey: (window.SUPABASE_ENV && window.SUPABASE_ENV.anonKey) || 'sb_publishable_s1-MKjKR913WUIF1XlwjYA_Tfdime-0',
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
