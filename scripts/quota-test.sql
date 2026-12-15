-- For a fresh local test cluster only.
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create table auth.users (id uuid primary key);
insert into auth.users values('11111111-1111-1111-1111-111111111111');
\ir ../supabase/migrations/20261215000100_art_quota.sql
set role service_role;
do $$
declare u uuid := '11111111-1111-1111-1111-111111111111';
begin
  assert not has_function_privilege('authenticated','public.reserve_art_units(uuid,integer)','execute');
  assert not has_table_privilege('anon','public.art_quota','select');
  assert public.reserve_art_units(u,20);
  assert not public.reserve_art_units(u,5);
  update public.art_quota set last_call=now()-interval '10 seconds';
  assert public.reserve_art_units(u,20);
  update public.art_quota set last_call=now()-interval '10 seconds';
  assert not public.reserve_art_units(u,1);
  update public.art_quota set bucket=bucket-1;
  assert public.reserve_art_units(u,1);
  assert (select spent from public.art_quota where account=u)=1;
end $$;
