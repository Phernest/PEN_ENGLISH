-- ============================================================================
-- nyanpen301 — Supabase PostgreSQL Schema, RLS Policies & RPC Functions
-- Hybrid Local-First + Cloud Sync (0 MB Storage: IPA + external audio URLs)
-- Run once in Supabase Dashboard -> SQL Editor -> New Query -> Run
-- ============================================================================

-- 1. PROFILES (1 row per authenticated learner)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  class_code text not null default '',
  streak_count integer not null default 0,
  streak_last_date text,
  plan_mode text not null default 'cram3' check (plan_mode in ('cram3', 'full7')),
  accent text not null default 'en-US' check (accent in ('en-US', 'en-GB')),
  speech_rate numeric not null default 0.92,
  leaderboard_opt_in boolean not null default false,
  plan_checks jsonb not null default '{}'::jsonb,
  cram_checks jsonb not null default '{"c1":false,"c2":false,"c3":false,"c4":false,"c5":false}'::jsonb,
  diagnostic_result jsonb,
  completed_batches jsonb not null default '{}'::jsonb,
  srs_review_log jsonb not null default '{"date":"","cardIds":[],"totalRatings":0}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 2. SHARED VOCAB AUDIO & IPA CACHE (0 MB Storage — text IPA + external mp3 URLs)
create table if not exists public.vocab_audio_cache (
  word_norm text primary key,
  word text not null,
  ipa_us text not null default '',
  ipa_uk text not null default '',
  audio_url_us text not null default '',
  audio_url_uk text not null default '',
  part_of_speech text not null default '',
  source text not null default 'dictionaryapi',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. PRIVATE CUSTOM VOCAB CARDS PER USER
create table if not exists public.custom_vocab (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  unit smallint not null default 1 check (unit between 1 and 10),
  cat text not null default 'Tự tạo',
  en text not null,
  ipa text not null default '/.../',
  audio_url_us text not null default '',
  audio_url_uk text not null default '',
  vi text not null,
  ex text not null default '',
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- 4. 5-LEVEL LEITNER SRS PROGRESS
create table if not exists public.user_srs_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  card_id text not null,
  level smallint not null default 1 check (level between 1 and 5),
  interval_days numeric not null default 0,
  ease_factor numeric not null default 2.5,
  due_at bigint not null default 0,
  wrong_count integer not null default 0,
  status text not null default 'learning' check (status in ('unlearned', 'learning', 'mastered')),
  reps integer not null default 0,
  last_reviewed bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, card_id)
);

-- 5. QUIZ PROGRESS (500-QUESTION BANK)
create table if not exists public.user_quiz_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  question_id text not null,
  selected smallint not null,
  correct boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, question_id)
);

-- 6. READING PROGRESS (10 PASSAGES / 40 QUESTIONS)
create table if not exists public.user_reading_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  question_id text not null,
  selected smallint not null,
  correct boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, question_id)
);

-- 7. WRITING DRAFTS & SELF-CHECK RUBRICS (50 TOPICS)
create table if not exists public.user_writing_drafts (
  user_id uuid not null references auth.users(id) on delete cascade,
  topic_id text not null,
  text text not null default '',
  checked_bullets jsonb not null default '{}'::jsonb,
  rubric jsonb not null default '{}'::jsonb,
  word_count integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, topic_id)
);

-- 8. VIRTUAL EXAM HISTORY
create table if not exists public.user_exam_history (
  user_id uuid not null references auth.users(id) on delete cascade,
  exam_id text not null,
  title text not null,
  taken_at bigint not null,
  total integer not null default 0,
  correct integer not null default 0,
  pct integer not null default 0,
  score10 numeric not null default 0,
  elapsed_ms integer not null default 0,
  skill_stats jsonb not null default '{}'::jsonb,
  unit_stats jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, exam_id)
);

-- 9. PERSONAL PER-UNIT THEORY NOTES
create table if not exists public.user_theory_notes (
  user_id uuid not null references auth.users(id) on delete cascade,
  unit smallint not null check (unit between 1 and 10),
  note text not null default '',
  updated_at timestamptz not null default now(),
  primary key (user_id, unit)
);

-- 10. GUIDED MICRO-LEARNING PROGRESS (30 MODULES)
create table if not exists public.user_guided_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  module_id text not null,
  state jsonb not null default '{}'::jsonb,
  completed boolean not null default false,
  final_best_score smallint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, module_id)
);

-- Indexes for fast leaderboard aggregation & per-user pulls
create index if not exists idx_profiles_leaderboard on public.profiles (leaderboard_opt_in) where leaderboard_opt_in = true;
create index if not exists idx_user_srs_user_status on public.user_srs_progress (user_id, status);
create index if not exists idx_user_exam_user_score on public.user_exam_history (user_id, score10 desc);

-- ============================================================================
-- AUTO-CREATE PROFILE ON NEW USER SIGNUP
-- ============================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  default_name text;
begin
  default_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(new.email, 'Hoc vien'), '@', 1)
  );
  insert into public.profiles (id, display_name)
  values (new.id, left(default_name, 60))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================================
-- STRICT ROW LEVEL SECURITY (RLS) ON EVERY TABLE
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.vocab_audio_cache enable row level security;
alter table public.custom_vocab enable row level security;
alter table public.user_srs_progress enable row level security;
alter table public.user_quiz_progress enable row level security;
alter table public.user_reading_progress enable row level security;
alter table public.user_writing_drafts enable row level security;
alter table public.user_exam_history enable row level security;
alter table public.user_theory_notes enable row level security;
alter table public.user_guided_progress enable row level security;

-- Profiles: strictly self-access
drop policy if exists "profiles_self_select" on public.profiles;
create policy "profiles_self_select" on public.profiles for select using (auth.uid() = id);
drop policy if exists "profiles_self_insert" on public.profiles;
create policy "profiles_self_insert" on public.profiles for insert with check (auth.uid() = id);
drop policy if exists "profiles_self_update" on public.profiles;
create policy "profiles_self_update" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

-- Shared IPA/Audio Cache: anyone (guest or logged-in) can read; writes go through validated RPC only
drop policy if exists "vocab_cache_public_read" on public.vocab_audio_cache;
create policy "vocab_cache_public_read" on public.vocab_audio_cache for select using (true);

-- Per-user private tables: strictly auth.uid() = user_id for all operations
drop policy if exists "custom_vocab_self_all" on public.custom_vocab;
create policy "custom_vocab_self_all" on public.custom_vocab
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "user_srs_self_all" on public.user_srs_progress;
create policy "user_srs_self_all" on public.user_srs_progress
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "user_quiz_self_all" on public.user_quiz_progress;
create policy "user_quiz_self_all" on public.user_quiz_progress
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "user_reading_self_all" on public.user_reading_progress;
create policy "user_reading_self_all" on public.user_reading_progress
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "user_writing_self_all" on public.user_writing_drafts;
create policy "user_writing_self_all" on public.user_writing_drafts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "user_exam_self_all" on public.user_exam_history;
create policy "user_exam_self_all" on public.user_exam_history
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "user_notes_self_all" on public.user_theory_notes;
create policy "user_notes_self_all" on public.user_theory_notes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "user_guided_self_all" on public.user_guided_progress;
create policy "user_guided_self_all" on public.user_guided_progress
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============================================================================
-- RPC 1: SAFE SHARED CACHE UPSERT FOR IPA & EXTERNAL AUDIO URLS
-- ============================================================================
create or replace function public.upsert_vocab_audio_cache(
  p_word text,
  p_ipa_us text default '',
  p_ipa_uk text default '',
  p_audio_url_us text default '',
  p_audio_url_uk text default '',
  p_part_of_speech text default '',
  p_source text default 'dictionaryapi'
)
returns public.vocab_audio_cache
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean text;
  v_norm text;
  v_row public.vocab_audio_cache;
begin
  if auth.uid() is null then
    raise exception 'Authentication required to cache vocabulary';
  end if;

  v_clean := left(trim(regexp_replace(coalesce(p_word, ''), '\s+', ' ', 'g')), 80);
  v_norm := lower(v_clean);
  if length(v_norm) < 1 then
    raise exception 'Invalid word';
  end if;

  -- Only allow https:// audio URLs or empty string
  if p_audio_url_us <> '' and left(p_audio_url_us, 8) <> 'https://' then
    p_audio_url_us := '';
  end if;
  if p_audio_url_uk <> '' and left(p_audio_url_uk, 8) <> 'https://' then
    p_audio_url_uk := '';
  end if;

  insert into public.vocab_audio_cache (
    word_norm, word, ipa_us, ipa_uk, audio_url_us, audio_url_uk, part_of_speech, source, updated_at
  )
  values (
    v_norm,
    v_clean,
    left(coalesce(p_ipa_us, ''), 80),
    left(coalesce(p_ipa_uk, ''), 80),
    left(coalesce(p_audio_url_us, ''), 400),
    left(coalesce(p_audio_url_uk, ''), 400),
    left(coalesce(p_part_of_speech, ''), 40),
    left(coalesce(p_source, 'dictionaryapi'), 32),
    now()
  )
  on conflict (word_norm) do update set
    ipa_us = case when public.vocab_audio_cache.ipa_us = '' then excluded.ipa_us else public.vocab_audio_cache.ipa_us end,
    ipa_uk = case when public.vocab_audio_cache.ipa_uk = '' then excluded.ipa_uk else public.vocab_audio_cache.ipa_uk end,
    audio_url_us = case when public.vocab_audio_cache.audio_url_us = '' then excluded.audio_url_us else public.vocab_audio_cache.audio_url_us end,
    audio_url_uk = case when public.vocab_audio_cache.audio_url_uk = '' then excluded.audio_url_uk else public.vocab_audio_cache.audio_url_uk end,
    part_of_speech = case when public.vocab_audio_cache.part_of_speech = '' then excluded.part_of_speech else public.vocab_audio_cache.part_of_speech end,
    updated_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

grant execute on function public.upsert_vocab_audio_cache(text, text, text, text, text, text, text) to authenticated;

-- ============================================================================
-- RPC 2: PRIVACY-SAFE OPT-IN STUDY LEADERBOARD (ZERO EMAILS / ZERO RAW ROWS)
-- ============================================================================
create or replace function public.get_study_leaderboard(limit_n integer default 15)
returns table (
  display_name text,
  streak_count integer,
  learned_words bigint,
  mastered_words bigint,
  best_exam_score numeric,
  exam_count bigint,
  is_me boolean
)
language sql
security definer
set search_path = public
as $$
  select
    case
      when trim(coalesce(p.display_name, '')) <> '' then left(trim(p.display_name), 36)
      else 'Học viên PEN301'
    end as display_name,
    p.streak_count,
    coalesce(s.learned_cnt, 0) as learned_words,
    coalesce(s.mastered_cnt, 0) as mastered_words,
    coalesce(e.best_score, 0) as best_exam_score,
    coalesce(e.exam_cnt, 0) as exam_count,
    (p.id = auth.uid()) as is_me
  from public.profiles p
  left join (
    select
      user_id,
      count(*) filter (where last_reviewed > 0) as learned_cnt,
      count(*) filter (where status = 'mastered' or level >= 4) as mastered_cnt
    from public.user_srs_progress
    group by user_id
  ) s on s.user_id = p.id
  left join (
    select
      user_id,
      max(score10) as best_score,
      count(*) as exam_cnt
    from public.user_exam_history
    group by user_id
  ) e on e.user_id = p.id
  where p.leaderboard_opt_in = true
  order by
    p.streak_count desc,
    coalesce(s.learned_cnt, 0) desc,
    coalesce(e.best_score, 0) desc
  limit greatest(1, least(coalesce(limit_n, 15), 50));
$$;

grant execute on function public.get_study_leaderboard(integer) to anon, authenticated;

-- ============================================================================
-- EXPLICIT LEAST-PRIVILEGE TABLE GRANTS (for hardened Supabase default roles)
-- ============================================================================
grant usage on schema public to anon, authenticated;
grant select on public.vocab_audio_cache to anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on
  public.custom_vocab,
  public.user_srs_progress,
  public.user_quiz_progress,
  public.user_reading_progress,
  public.user_writing_drafts,
  public.user_exam_history,
  public.user_theory_notes,
  public.user_guided_progress
to authenticated;
