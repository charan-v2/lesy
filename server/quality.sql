-- Permanent quality-v2 ticket, independent of the client idempotency key.
create function lesy_meter.quality_v2(actor uuid,event text,ticket uuid,cost int)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  fixed constant uuid := 'da52e217-1371-4537-9637-89c547799928';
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
  if spent<>1310077 or spent+30000>2000000 or (result->>'remaining')::int<1
    or (select count(*) from lesy_meter.qa_tickets)<>2
    or exists(select from lesy_meter.attempts where id=fixed)
    or (select count(*) from lesy_meter.qa_tickets t join lesy_meter.attempts a using(id)
        where not t.pending and a.account=actor and a.state='success' and a.micros=77)<>1
    or (select count(*) from lesy_meter.qa_tickets t join lesy_meter.attempts a using(id)
        where not t.pending and a.account=actor and a.state='failed' and a.micros=30000)<>1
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
revoke all on function lesy_meter.quality_v2(uuid,text,uuid,int) from public,anon,authenticated,service_role;
grant execute on function lesy_meter.quality_v2(uuid,text,uuid,int) to lesy_meter;
