-- Trainer bookings: after two people match, if one of them has "I'm a personal trainer" on
-- their profile, the other can request a session. The trainer confirms or declines; either of
-- them can cancel. Bookings are only visible to the two people involved.
-- Run once in the Supabase SQL Editor. Safe to re-run.
begin;

create table if not exists public.trainer_booking (
  booking_id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.match_requests (id) on delete cascade,
  client_id uuid not null references auth.users (id) on delete cascade,
  trainer_id uuid not null references auth.users (id) on delete cascade,
  session_type text not null check (length(session_type) between 1 and 60),
  session_date date not null,
  session_time text not null check (length(session_time) between 1 and 20),
  duration_minutes int not null check (duration_minutes between 15 and 240),
  location text not null check (length(location) between 1 and 120),
  notes text not null default '' check (length(notes) <= 500),
  price int check (price between 0 and 100000),          -- from the trainer's hourly rate
  status text not null default 'requested' check (status in ('requested', 'confirmed', 'declined', 'cancelled')),
  cancelled_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint trainer_booking_not_self check (client_id <> trainer_id)
);
create index if not exists trainer_booking_match_idx on public.trainer_booking (match_id, session_date);
create index if not exists trainer_booking_trainer_idx on public.trainer_booking (trainer_id, status);
create index if not exists trainer_booking_client_idx on public.trainer_booking (client_id);

-- Read your own bookings directly; every change goes through the two functions below.
alter table public.trainer_booking enable row level security;
revoke all on public.trainer_booking from anon, authenticated;
grant select on public.trainer_booking to authenticated;
drop policy if exists "people in the booking read it" on public.trainer_booking;
create policy "people in the booking read it" on public.trainer_booking for select to authenticated
  using ((select auth.uid()) in (client_id, trainer_id));

-- Request a session with the trainer you're matched with. Checks the match is accepted and
-- that the other person has the trainer toggle on; the price comes from their rate.
create or replace function public.request_trainer_booking(
  p_match_id uuid, p_session_type text, p_date date, p_time text, p_minutes int, p_location text, p_notes text)
returns public.trainer_booking language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); m public.match_requests; trainer uuid; rate numeric; booking public.trainer_booking;
begin
  if me is null then raise exception 'Sign in to book a session.' using errcode = '42501'; end if;
  select * into m from public.match_requests where id = p_match_id;
  if m.id is null or m.status <> 'accepted' or me not in (m.from_user_id, m.to_user_id) then
    raise exception 'You can only book trainers you''ve matched with.' using errcode = '42501';
  end if;
  trainer := case when m.from_user_id = me then m.to_user_id else m.from_user_id end;
  select nullif(regexp_replace(coalesce(d.profile -> 'trainer' ->> 'rate', ''), '[^0-9]', '', 'g'), '')::numeric
    into rate
    from public.discover_profiles d
    where d.id = trainer and coalesce(d.profile ->> 'isTrainer', 'false') = 'true';
  if not found then raise exception 'This person isn''t taking training bookings.' using errcode = '42501'; end if;
  if p_date < current_date then raise exception 'Pick a day from today on.' using errcode = '22023'; end if;
  insert into public.trainer_booking (match_id, client_id, trainer_id, session_type, session_date, session_time,
      duration_minutes, location, notes, price)
    values (p_match_id, me, trainer, btrim(p_session_type), p_date, btrim(p_time), p_minutes, btrim(p_location),
      coalesce(btrim(p_notes), ''), case when rate is null then null else round(rate * p_minutes / 60)::int end)
    returning * into booking;
  return booking;
end; $$;

-- The trainer confirms or declines a request; either person can cancel a request or a
-- confirmed session.
create or replace function public.set_trainer_booking_status(p_booking_id uuid, p_status text)
returns public.trainer_booking language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); booking public.trainer_booking;
begin
  if me is null then raise exception 'Sign in to change this booking.' using errcode = '42501'; end if;
  select * into booking from public.trainer_booking where booking_id = p_booking_id for update;
  if booking.booking_id is null or me not in (booking.client_id, booking.trainer_id) then
    raise exception 'That booking wasn''t found.' using errcode = '42501';
  end if;
  if p_status in ('confirmed', 'declined') then
    if me <> booking.trainer_id then raise exception 'Only the trainer can confirm or decline.' using errcode = '42501'; end if;
    if booking.status <> 'requested' then raise exception 'This request was already answered.' using errcode = '22023'; end if;
  elsif p_status = 'cancelled' then
    if booking.status not in ('requested', 'confirmed') then raise exception 'This booking can''t be cancelled.' using errcode = '22023'; end if;
  else
    raise exception 'Unknown booking status.' using errcode = '22023';
  end if;
  update public.trainer_booking
    set status = p_status,
        cancelled_by = case when p_status = 'cancelled' then me else cancelled_by end,
        updated_at = now()
    where booking_id = p_booking_id
    returning * into booking;
  return booking;
end; $$;

revoke all on function public.request_trainer_booking(uuid, text, date, text, int, text, text),
  public.set_trainer_booking_status(uuid, text) from public, anon;
grant execute on function public.request_trainer_booking(uuid, text, date, text, int, text, text),
  public.set_trainer_booking_status(uuid, text) to authenticated;

-- Live updates: the trainer sees a new request, the client sees the answer.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'trainer_booking') then
    alter publication supabase_realtime add table public.trainer_booking;
  end if;
end $$;

notify pgrst, 'reload schema';
commit;
