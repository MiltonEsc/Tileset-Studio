-- Local migration only. A request reserves its budget before contacting OpenAI.
create table public.art_quota (
  account uuid primary key references auth.users(id) on delete cascade,
  bucket date not null,
  spent integer not null,
  last_call timestamptz not null
);
alter table public.art_quota enable row level security;
revoke all on public.art_quota from public, anon, authenticated;

create function public.reserve_art_units(uid uuid, units integer) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare day_utc date := (now() at time zone 'UTC')::date;
begin
  if units not in (1,5,10,20) then return false; end if;
  insert into public.art_quota as q values(uid,day_utc,units,now())
  on conflict(account) do update set
    bucket=day_utc, last_call=now(),
    spent=case when q.bucket=day_utc then q.spent+units else units end
  where q.last_call <= now()-interval '3 seconds'
    and (q.bucket<>day_utc or q.spent+units<=40);
  return found;
end $$;
revoke all on function public.reserve_art_units(uuid,integer) from public, anon, authenticated;
grant execute on function public.reserve_art_units(uuid,integer) to service_role;
grant select,insert,update on public.art_quota to service_role;
