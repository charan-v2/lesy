-- Additive only. No changes to existing accounts, attempts or pool.
create table lesy_meter.browsers (
 digest text primary key, actor uuid unique not null default gen_random_uuid(),
 expires timestamptz not null default now()+interval '30 days'
);
create table lesy_meter.networks (
 digest text primary key, expires timestamptz not null,
 issued int not null default 0, requests int not null default 0
);
create table lesy_meter.salt (secret text not null);
insert into lesy_meter.salt values(gen_random_uuid()::text||gen_random_uuid()::text);
alter table lesy_meter.browsers enable row level security;
alter table lesy_meter.networks enable row level security;
alter table lesy_meter.salt enable row level security;
revoke all on lesy_meter.browsers,lesy_meter.networks,lesy_meter.salt from public,anon,authenticated,service_role,lesy_meter;
create function lesy_meter.network_key() returns text language sql security definer set search_path='' as $$
 select secret from lesy_meter.salt
$$;
create function lesy_meter.guest(browser_hash text,network_hash text,action text,ticket uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 who uuid;
 stamp timestamptz;
 result jsonb;
begin
 if browser_hash is null or network_hash is null or browser_hash !~ '^[0-9a-f]{64}$' or network_hash !~ '^[0-9a-f]{64}$'
 or action is null or action not in ('issue','check','reserve') then raise exception 'Invalid guest request'; end if;
 perform 1 from lesy_meter.pool where singleton for update;
 stamp:=clock_timestamp();
 delete from lesy_meter.networks where expires<=stamp;
 delete from lesy_meter.browsers where expires<=stamp;
 if action='check' then
   select actor into who from lesy_meter.browsers where digest=browser_hash;
   return jsonb_build_object('actor',who);
 end if;
 insert into lesy_meter.networks(digest,expires) values(network_hash,stamp+interval '1 hour') on conflict do nothing;
 if action='issue' then
   update lesy_meter.networks set issued=issued+1 where digest=network_hash and issued<20;
   if not found then return '{"limited":true}'::jsonb; end if;
   insert into lesy_meter.browsers(digest) values(browser_hash) returning actor into who;
   return jsonb_build_object('actor',who);
 end if;
 select actor into strict who from lesy_meter.browsers where digest=browser_hash;
 if exists(select from lesy_meter.networks where digest=network_hash and requests>=60) then
   return lesy_meter.lookup(who,'status',null,null)||'{"code":"network"}'::jsonb;
 end if;
 result:=lesy_meter.lookup(who,'reserve',ticket,null);
 if result->>'code'='ok' then
   update lesy_meter.networks set requests=requests+1 where digest=network_hash;
 end if;
 return result;
end
$$;
revoke all on function lesy_meter.network_key(),lesy_meter.guest(text,text,text,uuid) from public,anon,authenticated,service_role;
grant execute on function lesy_meter.network_key(),lesy_meter.guest(text,text,text,uuid) to lesy_meter;
