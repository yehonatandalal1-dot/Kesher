-- =====================================================================
-- קשר – סכמת Supabase
-- מריצים פעם אחת: Supabase → SQL Editor → New query → מדביקים הכל → Run.
-- תואם ל-CloudAdapter שב-storage.js.
-- =====================================================================

-- ---------- 1. profiles ----------
create table if not exists public.profiles (
  id               uuid primary key references auth.users on delete cascade,
  first_name       text not null check (char_length(first_name) between 2 and 20),
  age              int  not null check (age between 18 and 99),
  gender           text not null check (gender in ('m','f')),     -- המשתמש
  seeking          text not null check (seeking in ('m','f')),    -- כיוון היכרות
  region           text not null,
  intent_declared  boolean not null default false,                -- הצהרת כוונה רצינית
  honesty_declared boolean not null default false,                -- הצהרת כנות ואחריות
  verified         boolean not null default false,                -- אימייל מאומת
  intent_verified  boolean not null default false,                -- "פרופיל מאומת כוונה"
  focus_mode       boolean not null default false,                -- היכרות ממוקדת
  paused           boolean not null default false,                -- השהיה
  consents         jsonb,
  details          jsonb,
  photos           text[] not null default '{}',                 -- כתובות התמונות (הראשונה = ראשית)                                        -- גובה, עיניים, שיער, מצב משפחתי... (מוצא רק אם המשתמש בחר להציג)
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- עדכון לפרויקטים שכבר הריצו גרסה קודמת של הקובץ
alter table public.profiles add column if not exists details jsonb;
alter table public.profiles add column if not exists photos text[] not null default '{}';

-- ---------- 2. vision_answers ----------
create table if not exists public.vision_answers (
  user_id     uuid primary key references public.profiles on delete cascade,
  answers     jsonb not null,            -- {"a":[dream,[v1,v2,v3],home,faith,talk,pace,feel]}
  dream_text  text check (char_length(dream_text) <= 200),
  value_tags  text[] not null default '{}',   -- אשכולות ערכים (faith, trust, family...)
  dream_tags  text[] not null default '{}',   -- אשכולות שזוהו בחלום (family, giving, calm...)
  updated_at  timestamptz not null default now()
);

-- ---------- העדפות חיפוש (פרטיות: רק בעל החשבון קורא ועורך) ----------
create table if not exists public.user_prefs (
  user_id     uuid primary key references public.profiles on delete cascade,
  prefs       jsonb not null,
  updated_at  timestamptz not null default now()
);

-- ---------- 3. matches ----------
create table if not exists public.matches (
  id            uuid primary key default gen_random_uuid(),
  user_a        uuid not null references public.profiles on delete cascade,
  user_b        uuid not null references public.profiles on delete cascade,
  score         int  check (score between 0 and 100),
  axes          jsonb,                   -- {"dream":..,"values":..,"home":..,"life":..}
  reasons       jsonb,                   -- 3 נקודות חיבור (טקסט)
  status        text not null default 'pending'
                check (status in ('pending','active_chat','closed_respectfully','dismissed')),
  created_by    uuid references public.profiles on delete set null,
  dismissed_by  uuid references public.profiles on delete set null,
  closed_by     uuid references public.profiles on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (user_a, user_b),
  check (user_a < user_b)
);

-- ---------- 4. messages ----------
create table if not exists public.messages (
  id          uuid primary key default gen_random_uuid(),
  match_id    uuid not null references public.matches on delete cascade,
  sender_id   uuid not null references public.profiles on delete cascade,
  body        text not null check (char_length(body) between 1 and 2000),
  created_at  timestamptz not null default now()
);
create index if not exists messages_match_idx on public.messages (match_id, created_at);

-- ---------- 5. pilot_feedback ----------
create table if not exists public.pilot_feedback (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references public.profiles on delete set null,   -- אופציונלי
  liked       text,     -- מה הכי אהבת
  unclear     text,     -- מה הרגיש לא ברור / ארוך
  rating      int check (rating between 1 and 5),   -- עד כמה שונה וטוב יותר
  created_at  timestamptz not null default now()
);

-- ---------- בטיחות וניהול ----------
create table if not exists public.blocks (
  blocker uuid references public.profiles on delete cascade,
  blocked uuid references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked)
);
create table if not exists public.reports (
  id bigserial primary key,
  reporter uuid references public.profiles on delete set null,
  reported uuid references public.profiles on delete set null,
  reason text, note text, transcript jsonb,
  created_at timestamptz not null default now()
);
create table if not exists public.events (
  id bigserial primary key,
  user_id uuid references public.profiles on delete cascade,
  name text not null, data jsonb,
  created_at timestamptz not null default now()
);
create table if not exists public.admins (user_id uuid primary key references auth.users on delete cascade);

-- ---------- עזרים ----------
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from admins where user_id = auth.uid()) $$;

create or replace function public.is_blocked_between(x uuid, y uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from blocks where (blocker = x and blocked = y) or (blocker = y and blocked = x)) $$;

create or replace function public.touch_updated_at() returns trigger language plpgsql as
$$ begin new.updated_at = now(); return new; end $$;
drop trigger if exists t_profiles on public.profiles;
create trigger t_profiles before update on public.profiles for each row execute function public.touch_updated_at();
drop trigger if exists t_answers on public.vision_answers;
create trigger t_answers before update on public.vision_answers for each row execute function public.touch_updated_at();
drop trigger if exists t_matches on public.matches;
create trigger t_matches before update on public.matches for each row execute function public.touch_updated_at();

-- ---------- Row Level Security ----------
alter table public.profiles       enable row level security;
alter table public.vision_answers enable row level security;
alter table public.matches        enable row level security;
alter table public.messages       enable row level security;
alter table public.pilot_feedback enable row level security;
alter table public.blocks         enable row level security;
alter table public.reports        enable row level security;
alter table public.events         enable row level security;
alter table public.admins         enable row level security;
alter table public.user_prefs     enable row level security;

-- נראות פרופיל: פונקציה אחת (security definer) כדי למנוע רקורסיה בין המדיניות של profiles ושל vision_answers.
-- גלוי לך: מועמד מאומת, פעיל, עם שאלון, בלי חסימה ביניכם; או מי שכבר נמצא איתך בהתאמה.
create or replace function public.profile_visible(pid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select pid = auth.uid()
    or (
      not is_blocked_between(auth.uid(), pid)
      and (
        exists (select 1 from profiles p where p.id = pid and p.verified and not p.paused
                and exists (select 1 from vision_answers v where v.user_id = pid))
        or exists (select 1 from matches m where (m.user_a = auth.uid() and m.user_b = pid) or (m.user_b = auth.uid() and m.user_a = pid))
      )
    )
$$;

-- profiles: עורכים רק את עצמך, רואים רק פרופילים גלויים
drop policy if exists p_own on public.profiles;
create policy p_own on public.profiles for all to authenticated using (id = auth.uid()) with check (id = auth.uid());
drop policy if exists p_candidates on public.profiles;
create policy p_candidates on public.profiles for select to authenticated using (profile_visible(id));
drop policy if exists p_matched on public.profiles;

-- vision_answers: עורכים רק את שלך, קוראים תשובות של פרופילים גלויים
drop policy if exists v_own on public.vision_answers;
create policy v_own on public.vision_answers for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists v_visible on public.vision_answers;
create policy v_visible on public.vision_answers for select to authenticated using (profile_visible(user_id));

-- user_prefs: רק בעל החשבון
drop policy if exists up_own on public.user_prefs;
create policy up_own on public.user_prefs for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- matches: רק שני הצדדים
drop policy if exists m_read on public.matches;
create policy m_read on public.matches for select to authenticated using (auth.uid() in (user_a, user_b));
drop policy if exists m_insert on public.matches;
create policy m_insert on public.matches for insert to authenticated with check (
  auth.uid() in (user_a, user_b) and created_by = auth.uid() and not is_blocked_between(user_a, user_b));
drop policy if exists m_update on public.matches;
create policy m_update on public.matches for update to authenticated using (auth.uid() in (user_a, user_b)) with check (auth.uid() in (user_a, user_b));

-- messages: קוראים ושולחים רק בהתאמות שלך, רק כשהשיחה פתוחה ואין חסימה
drop policy if exists msg_read on public.messages;
create policy msg_read on public.messages for select to authenticated using (
  exists (select 1 from matches m where m.id = match_id and auth.uid() in (m.user_a, m.user_b)));
drop policy if exists msg_send on public.messages;
create policy msg_send on public.messages for insert to authenticated with check (
  sender_id = auth.uid()
  and exists (select 1 from matches m where m.id = match_id and auth.uid() in (m.user_a, m.user_b)
              and m.status in ('pending','active_chat') and not is_blocked_between(m.user_a, m.user_b)));

-- pilot_feedback: כל אחד יכול לשלוח (גם בלי חשבון), רק מייסדים קוראים
drop policy if exists fb_insert on public.pilot_feedback;
create policy fb_insert on public.pilot_feedback for insert to anon, authenticated with check (user_id is null or user_id = auth.uid());
drop policy if exists fb_read on public.pilot_feedback;
create policy fb_read on public.pilot_feedback for select to authenticated using (is_admin());

drop policy if exists b_own on public.blocks;
create policy b_own on public.blocks for all to authenticated using (blocker = auth.uid()) with check (blocker = auth.uid());
drop policy if exists r_insert on public.reports;
create policy r_insert on public.reports for insert to authenticated with check (reporter = auth.uid());
drop policy if exists r_read on public.reports;
create policy r_read on public.reports for select to authenticated using (is_admin());
drop policy if exists e_insert on public.events;
create policy e_insert on public.events for insert to authenticated with check (user_id = auth.uid());
drop policy if exists e_read on public.events;
create policy e_read on public.events for select to authenticated using (is_admin());

-- ---------- Realtime ----------
do $$ begin
  begin alter publication supabase_realtime add table public.messages; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.matches;  exception when duplicate_object then null; end;
end $$;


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

-- ---------- נתוני מסך המייסד ----------
create or replace function public.admin_stats() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not is_admin() then raise exception 'not admin'; end if;
  select jsonb_build_object(
    'signups',       (select count(*) from profiles),
    'verified',      (select count(*) from profiles where verified),
    'quizComplete',  (select count(*) from vision_answers),
    'matchesShown',  (select count(*) from matches),
    'chatsStarted',  (select count(*) from matches where status in ('active_chat','closed_respectfully')),
    'messages',      (select count(*) from messages),
    'chatsEnded',    (select count(*) from matches where status = 'closed_respectfully'),
    'passes',        (select count(*) from matches where status = 'dismissed'),
    'blocks',        (select count(*) from blocks),
    'reports',       (select coalesce(jsonb_agg(jsonb_build_object('data', jsonb_build_object('partnerId', reported, 'reason', reason), 'createdAt', created_at) order by created_at desc), '[]') from reports),
    'feedback',      (select coalesce(jsonb_agg(jsonb_build_object('data', jsonb_build_object('liked', liked, 'unclear', unclear, 'rating', rating), 'createdAt', created_at) order by created_at desc), '[]') from pilot_feedback),
    'closures',      (select coalesce(jsonb_agg(jsonb_build_object('data', data)), '[]') from events where name in ('pass','chat_ended'))
  ) into r;
  return r;
end $$;

-- ---------- מחיקת חשבון עצמית ----------
create or replace function public.delete_my_account() returns void language plpgsql security definer set search_path = public as $$
begin
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from anon;

-- ---------- להפוך את עצמך למייסד (מריצים ידנית, אחרי שנרשמת) ----------
-- insert into public.admins (user_id) select id from auth.users where email = 'YOUR@EMAIL.com';
