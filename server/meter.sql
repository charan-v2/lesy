-- Apply once as migration owner. No login/password, public API or funded balance.
create role lesy_meter nologin noinherit;
create schema lesy_meter;
revoke all on schema lesy_meter from public;
create table lesy_meter.pool (
  singleton boolean primary key default true check (singleton),
  micros integer not null default 0 check (micros between 0 and 2000000)
);
insert into lesy_meter.pool default values;
create table lesy_meter.attempts (
  id uuid primary key,
  account uuid not null,
  started timestamptz not null,
  day date not null,
  state text not null check (state in ('pending','failed','success')),
  micros int not null check (micros between 1 and 320000)
);
create unique index one_pending on lesy_meter.attempts(account) where state='pending';
create index by_day on lesy_meter.attempts(account, day, state);
alter table lesy_meter.pool enable row level security;
alter table lesy_meter.attempts enable row level security;
revoke all on all tables in schema lesy_meter from public, lesy_meter;

-- Every operation takes the singleton lock first. The runtime can only call
-- this function. A network round trip never runs inside a SQL transaction.
create function lesy_meter.lookup(actor uuid, event text, ticket uuid, cost int)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  stamp timestamptz;
  today date;
  used int;
  spent int;
  code text := 'ok';
  hold constant int := 320000;
begin
  if actor is null or event is null then raise exception 'Missing identity or operation'; end if;
  select micros into strict spent from lesy_meter.pool where singleton for update;
  stamp := clock_timestamp();
  today := (stamp at time zone 'Europe/Berlin')::date;
  -- An interrupted worker cannot settle after expiry. Keep its full hold.
  update lesy_meter.attempts set state='failed'
    where account=actor and state='pending' and started < stamp - interval '2 minutes';
  if event in ('success','failed') then
    if event='failed' then cost := hold; end if;
    if cost is null or cost not between 1 and hold then raise exception 'Invalid cost'; end if;
    update lesy_meter.attempts set state=event, micros=cost
      where id=ticket and account=actor and state='pending';
    if not found then raise exception 'Invalid settlement'; end if;
    spent := spent - hold + cost;
    update lesy_meter.pool set micros=spent where singleton;
  elsif event not in ('status','reserve') then raise exception 'Invalid operation';
  end if;
  select count(*) into used from lesy_meter.attempts
    where account=actor and day=today and state='success';
  if event in ('status','reserve') then
    if exists(select from lesy_meter.attempts where account=actor and state='pending') then code := 'busy';
    elsif used >= 30 then code := 'personal';
    elsif spent + hold > 2000000 then code := 'shared';
    elsif event='reserve' then
      if ticket is null or exists(select from lesy_meter.attempts where id=ticket) then code := 'duplicate';
      else
        insert into lesy_meter.attempts values(ticket,actor,stamp,today,'pending',hold);
        update lesy_meter.pool set micros=spent+hold where singleton;
      end if;
    end if;
  end if;
  return jsonb_build_object('code',code,'remaining',30-used,
    'resetAt',extract(epoch from ((today+1)::timestamp at time zone 'Europe/Berlin'))::bigint,
    'pristine',spent=0);
end
$$;
revoke all on all functions in schema lesy_meter from public;
grant usage on schema lesy_meter to lesy_meter;
grant execute on function lesy_meter.lookup(uuid,text,uuid,int) to lesy_meter;
