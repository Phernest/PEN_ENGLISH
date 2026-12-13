-- ============================================================================
-- nyanpen301 — Explicit Least-Privilege Table Grants for Supabase Roles
-- Required on Supabase projects with hardened default schema privileges.
-- RLS policies still enforce auth.uid() = user_id on every private user table.
-- Run in Supabase Dashboard -> SQL Editor -> New Query -> Run
-- ============================================================================

grant usage on schema public to anon, authenticated;

-- Shared IPA & external audio URL cache: public read-only (writes via RPC only)
grant select on public.vocab_audio_cache to anon, authenticated;

-- Private user tables: authenticated role only (strictly gated by RLS auth.uid())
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

-- RPC execution grants (idempotent)
grant execute on function public.upsert_vocab_audio_cache(text, text, text, text, text, text, text) to authenticated;
grant execute on function public.get_study_leaderboard(integer) to anon, authenticated;
