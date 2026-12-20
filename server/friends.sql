-- Run as the migration owner only after approval. The restricted runtime
-- role must already exist. Nothing is funded or enabled by this migration.
begin;
create schema lesy_beta;
revoke all on schema lesy_beta from public;
create table lesy_beta.pool (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  call_limit integer not null check (call_limit between 1 and 100),
  ceiling_micros integer not null check (ceiling_micros between 1 and 32000000),
  charged integer not null default 0 check (charged between 0 and call_limit and charged*320000 <= ceiling_micros)
);
create table lesy_beta.testers (
  account uuid primary key,
  enabled boolean not null default false,
  call_limit integer not null check (call_limit between 1 and 20),
  ceiling_micros integer not null check (ceiling_micros between 1 and 6400000),
  attempts uuid[] not null default '{}' check (cardinality(attempts) <= call_limit and cardinality(attempts)*320000 <= ceiling_micros),
  active uuid
);
revoke all on all tables in schema lesy_beta from public, lesy_friends;

-- Lock the pool before the tester on every attempt. One statement commits
-- both debits before dispatch. Reserve the same conservative $0.32 as the
-- solo pilot. Never erase history or refund a failed request automatically.
create function lesy_beta.reserve(uid uuid, attempt uuid) returns text
language plpgsql security definer strict set search_path = '' as $$
declare
  shared_row lesy_beta.pool%rowtype;
  person lesy_beta.testers%rowtype;
begin
  select * into shared_row from lesy_beta.pool where singleton for update;
  if not found or not shared_row.enabled then return 'closed'; end if;
  select * into person from lesy_beta.testers where account=uid for update;
  if not found or not person.enabled then return 'denied'; end if;
  if person.active is not null or attempt=any(person.attempts) then return 'busy'; end if;
  if shared_row.charged >= shared_row.call_limit
      or (shared_row.charged+1)*320000 > shared_row.ceiling_micros
      or cardinality(person.attempts) >= person.call_limit
      or (cardinality(person.attempts)+1)*320000 > person.ceiling_micros
    then return 'limit'; end if;
  update lesy_beta.pool set charged=charged+1 where singleton;
  update lesy_beta.testers set attempts=array_append(attempts,attempt),active=attempt where account=uid;
  return 'ok';
end;
$$;

-- Do not deliver an in-flight result if access was revoked.
create function lesy_beta.finish(uid uuid, attempt uuid) returns boolean
language plpgsql security definer strict set search_path = '' as $$
declare
  still_enabled boolean;
begin
  update lesy_beta.testers set active=null where account=uid and active=attempt
    returning enabled into still_enabled;
  return found and still_enabled and exists(select from lesy_beta.pool where enabled);
end;
$$;
revoke all on all functions in schema lesy_beta from public;
grant usage on schema lesy_beta to lesy_friends;
grant execute on function lesy_beta.reserve(uuid,uuid), lesy_beta.finish(uuid,uuid) to lesy_friends;
commit;
