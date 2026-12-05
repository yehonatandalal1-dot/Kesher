-- קשר אמיתי – עדכון: פרטים אישיים, העדפות חיפוש ותמונות
-- מי שכבר הריץ את supabase_schema.sql מריץ רק את הקובץ הזה (SQL Editor → New query → Run). בטוח להריץ שוב.
-- מי שמתחיל עכשיו מאפס: מספיק להריץ את supabase_schema.sql, הוא כבר כולל את זה.

alter table public.profiles add column if not exists details jsonb;   -- גובה, עיניים, שיער, מצב משפחתי... (מוצא רק אם המשתמש בחר להציג)

create table if not exists public.user_prefs (                        -- העדפות חיפוש: פרטיות, רק בעל החשבון רואה
  user_id     uuid primary key references public.profiles on delete cascade,
  prefs       jsonb not null,
  updated_at  timestamptz not null default now()
);
alter table public.user_prefs enable row level security;
drop policy if exists up_own on public.user_prefs;
create policy up_own on public.user_prefs for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

alter table public.profiles add column if not exists photos text[] not null default '{}';

-- ---------- תמונות (Supabase Storage) ----------
-- דלי ציבורי לקריאה (תמונות פרופיל מוצגות להתאמות), אבל כל משתמש מעלה ומוחק רק בתיקייה שלו.
insert into storage.buckets (id, name, public) values ('photos', 'photos', true) on conflict (id) do nothing;
update storage.buckets set file_size_limit = 5242880, allowed_mime_types = array['image/jpeg','image/png','image/webp'] where id = 'photos';
drop policy if exists photos_insert_own on storage.objects;
create policy photos_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists photos_update_own on storage.objects;
create policy photos_update_own on storage.objects for update to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists photos_delete_own on storage.objects;
create policy photos_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
