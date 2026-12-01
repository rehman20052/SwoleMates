-- Server-only counters for Google Places requests. Each attempt consumes quota,
-- including failed upstream calls. Limits are enforced atomically across workers.
create table if not exists public.gym_search_usage (
  usage_date date not null,
  user_id uuid not null,
  requests integer not null default 0 check (requests >= 0),
  primary key (usage_date, user_id)
);
alter table public.gym_search_usage enable row level security;
revoke all on public.gym_search_usage from public, anon, authenticated;

create or replace function public.reserve_gym_search(p_user_id uuid)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare
  day_utc date := (now() at time zone 'utc')::date;
  total_requests bigint;
  user_requests integer;
begin
  if p_user_id is null then return false; end if;
  -- Serialize reservations, including concurrent first requests for a user.
  perform pg_advisory_xact_lock(hashtext('gym-search-daily-quota'));
  select coalesce(sum(requests), 0) into total_requests from public.gym_search_usage where usage_date = day_utc;
  select requests into user_requests from public.gym_search_usage where usage_date = day_utc and user_id = p_user_id;
  if total_requests >= 100 or coalesce(user_requests, 0) >= 20 then return false; end if;
  insert into public.gym_search_usage (usage_date, user_id, requests) values (day_utc, p_user_id, 1)
  on conflict (usage_date, user_id) do update set requests = gym_search_usage.requests + 1;
  return true;
end;
$$;
revoke all on function public.reserve_gym_search(uuid) from public, anon, authenticated;
grant execute on function public.reserve_gym_search(uuid) to service_role;
