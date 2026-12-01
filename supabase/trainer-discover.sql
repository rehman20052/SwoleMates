-- Trainers on Discover. Run once in the Supabase SQL Editor after trainer-bookings.sql. Safe to re-run.
--
-- 1. Other people only see the profile fields listed in public_profile_fields (reliability-safety.sql).
--    That list was missing the trainer toggle, so nobody else could see that someone is a trainer
--    (no tag, no Book button). It was also missing "activities", so the Activities filter on
--    Discover never matched anyone. This adds activities, isTrainer and trainer. Nothing else changes.
-- 2. Adds the "Trainers only" Discover filter to discover_filter (and the activities column, if it's missing).
begin;

create or replace function public.public_profile_fields(profile jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) from jsonb_each(profile) where key = any(array[
    'fullName','age','gender','primaryGym','gymAddress','experienceLevel','goals','availabilityDays','availabilityTimes',
    'about','hometown','selectedGoals','prompts','photos','avatar','photoMedia','photoCaptions','displayLifts','bench','squat','deadlift','customLiftName','customLift',
    'activities','isTrainer','trainer']);
$$;

alter table public.discover_filter add column if not exists activities text[] not null default '{}';
alter table public.discover_filter add column if not exists trainers_only boolean not null default false;

notify pgrst, 'reload schema';
commit;
