-- Permanent quality-v4 ticket, independent of the client idempotency key.
create function lesy_meter.quality_v4(actor uuid,event text,ticket uuid,cost int)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  fixed constant uuid := '1ec45a54-a11b-4371-9cc9-7772dbc6ccd9';
  spent int;
  result jsonb;
  stamp timestamptz;
begin
  select micros into strict spent from lesy_meter.pool where singleton for update;
  -- Reuse the original identity, historical hold, Berlin quota and settlement checks.
  result := lesy_meter.qa(actor,'status',null,null);
  if event in ('success','failed') then
    return lesy_meter.qa(actor,event,fixed,cost);
  end if;
  if event is null or event not in ('reserve','status') then raise exception 'Invalid operation'; end if;
  -- The preceding one-shot checks its own prerequisites. Its record is immutable.
  if spent+30000>2000000 or (result->>'remaining')::int<1
    or (select count(*) from lesy_meter.qa_tickets)<>4
    or exists(select from lesy_meter.attempts where id=fixed)
    or not exists(select from lesy_meter.qa_tickets t join lesy_meter.attempts a using(id)
        where t.id='bb245249-ef19-4b41-b238-c239eb8f6ab8' and not t.pending
        and a.account=actor and a.state='success' and a.micros between 1 and 30000)
    then return result || jsonb_build_object('code','shared'); end if;
  if event='reserve' then
    if ticket is null or exists(select from lesy_meter.attempts where id=ticket)
      then return result || jsonb_build_object('code','duplicate'); end if;
    stamp:=clock_timestamp();
    insert into lesy_meter.attempts values(fixed,actor,stamp,(stamp at time zone 'Europe/Berlin')::date,'failed',30000);
    insert into lesy_meter.qa_tickets values(fixed,true);
    update lesy_meter.pool set micros=spent+30000 where singleton;
  end if;
  return result || jsonb_build_object('code','ok');
end
$$;
revoke all on function lesy_meter.quality_v4(uuid,text,uuid,int) from public,anon,authenticated,service_role;
grant execute on function lesy_meter.quality_v4(uuid,text,uuid,int) to lesy_meter;
