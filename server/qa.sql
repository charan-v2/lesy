-- One staging campaign. Lock the shared pool first. Record the conservative
-- failure immediately so even a crashed process leaves the full debit intact.
create table lesy_meter.qa_tickets(
  id uuid primary key references lesy_meter.attempts(id),
  pending boolean not null
);
alter table lesy_meter.qa_tickets enable row level security;
revoke all on lesy_meter.qa_tickets from public,anon,authenticated,service_role,lesy_meter;
create function lesy_meter.qa(actor uuid,event text,ticket uuid,cost int)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  spent int;
  stamp timestamptz;
  today date;
  code text := 'ok';
  used int;
  hold constant int := 30000;
begin
  select micros into strict spent from lesy_meter.pool where singleton for update;
  stamp := clock_timestamp();
  today := (stamp at time zone 'Europe/Berlin')::date;
  if actor is distinct from '__QA_UUID__'::uuid or not exists (
    select from auth.users where id=actor and email='__QA_EMAIL__'
    and email_confirmed_at is not null and not is_anonymous and deleted_at is null
    and created_at > (select max(started) from lesy_meter.attempts a where not exists
      (select from lesy_meter.qa_tickets t where t.id=a.id)))
    or spent < 1280000 or (select count(*) from lesy_meter.attempts
      where id in ('5a21a57b-7fd0-4263-a073-85a1d62a223a','c647fbec-a637-427b-9bb0-459ba4bbacea',
                   '20f5adb0-a868-4a47-a7dc-b8eb7dcad65b','101115cf-8ec5-46e9-93aa-41496a7ca7d7')
      and state='failed' and micros=320000 and account<>actor)<>4
    then raise exception 'Ineligible'; end if;
  if event in ('failed','success') then
    update lesy_meter.qa_tickets t set pending=false from lesy_meter.attempts a
      where t.id=ticket and t.pending and a.id=t.id and a.account=actor and a.state='failed'
      and a.started > stamp - interval '2 minutes';
    if not found then raise exception 'Unknown ticket'; end if;
    if event='success' then
      if cost is null or cost not between 1 and hold then raise exception 'Invalid charge'; end if;
      update lesy_meter.attempts set state='success',micros=cost where id=ticket;
      update lesy_meter.pool set micros=spent-hold+cost where singleton;
    end if;
  elsif event is null or event not in ('reserve','status') then raise exception 'Invalid event';
  end if;
  select count(*) into used from lesy_meter.attempts where account=actor and day=today and state='success';
  if event in ('status','reserve') then
    if exists(select from lesy_meter.qa_tickets t join lesy_meter.attempts a using(id)
        where t.pending and a.started > stamp - interval '2 minutes') then code:='busy';
    elsif used>=30 then code:='personal';
    elsif exists(select from lesy_meter.attempts where state='success') or
      (select count(*) from lesy_meter.qa_tickets)>=5 or spent+hold>2000000 then code:='shared';
    elsif event='reserve' then
      if ticket is null or exists(select from lesy_meter.attempts where id=ticket) then code:='duplicate';
      else
        insert into lesy_meter.attempts values(ticket,actor,stamp,today,'failed',hold);
        insert into lesy_meter.qa_tickets values(ticket,true);
        update lesy_meter.pool set micros=spent+hold where singleton;
      end if;
    end if;
  end if;
  return jsonb_build_object('code',code,'remaining',30-used,'pristine',false,
    'resetAt',extract(epoch from ((today+1)::timestamp at time zone 'Europe/Berlin'))::bigint);
end
$$;
revoke all on function lesy_meter.qa(uuid,text,uuid,int) from public,anon,authenticated,service_role;
grant execute on function lesy_meter.qa(uuid,text,uuid,int) to lesy_meter;
