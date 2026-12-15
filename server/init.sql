create table accounts(
 id uuid primary key default gen_random_uuid(),
 email text unique not null,
 password_hash text not null,
 recovery_hash text unique,
 recovery_until timestamptz
);
create table sessions(
 digest text primary key,
 account uuid not null references accounts on delete cascade,
 expires timestamptz not null default now()+interval '7 days'
);
create table documents(
 id uuid primary key default gen_random_uuid(),
 owner uuid not null references accounts on delete cascade,
 kind text not null check(kind in ('levels','assets','tilesets','stamps')),
 content jsonb not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index documents_by_owner on documents(owner,kind,created_at);
create table art_quota(
 account uuid primary key references accounts on delete cascade,
 bucket date not null, spent integer not null, last_call timestamptz not null
);
\getenv pw STUDIO_PASSWORD
create role studio_api login password :'pw';
grant select,insert,update,delete on accounts,sessions,documents,art_quota to studio_api;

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
