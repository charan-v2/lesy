-- Apply after guest-price.sql. No changes to existing rows or grants.
create or replace function lesy_meter.lookup(actor uuid, event text, ticket uuid, cost int)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  stamp timestamptz;
  today date;
  used int;
  spent int;
  code text := 'ok';
  hold int := 320000;
begin
  if actor is null or event is null then raise exception 'Missing identity or operation'; end if;
  select micros into strict spent from lesy_meter.pool where singleton for update;
  -- Guest Qwen Parasail only. Keep legacy and operator reservations unchanged.
  if exists(select from lesy_meter.browsers b where b.actor=lookup.actor) then hold := 40000; end if;
  stamp := clock_timestamp();
  today := (stamp at time zone 'Europe/Berlin')::date;
  -- An interrupted worker cannot settle after expiry. Keep its full hold.
  update lesy_meter.attempts set state='failed'
    where account=actor and state='pending' and started < stamp - interval '2 minutes';
  if event in ('success','failed') then
    -- Settle against the actual original reservation, even after a cookie expires.
    select micros into strict hold from lesy_meter.attempts
      where id=ticket and account=actor and state='pending' for update;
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
