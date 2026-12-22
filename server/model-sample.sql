-- Staging only. No additional grants on tables or on the Auth schema.
create or replace function lesy_meter.model_sample(actor uuid, ticket uuid, reserve_now boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  spent integer;
begin
  if actor is null or reserve_now is null
    or ticket is distinct from '101115cf-8ec5-46e9-93aa-41496a7ca7d7'::uuid
    then return false; end if;
  select micros into strict spent from lesy_meter.pool where singleton for update;
  if spent <> 960000 or (select count(*) from lesy_meter.attempts) <> 3
    or (select count(*) from lesy_meter.attempts
        where id in ('5a21a57b-7fd0-4263-a073-85a1d62a223a','c647fbec-a637-427b-9bb0-459ba4bbacea','20f5adb0-a868-4a47-a7dc-b8eb7dcad65b')
          and state='failed' and micros=320000 and account<>actor) <> 3
    or not exists (select from auth.users where id=actor
        and email='lesy-model@example.invalid' and email_confirmed_at is not null
        and not is_anonymous and deleted_at is null
        and created_at > (select max(started) from lesy_meter.attempts))
    then return false; end if;
  if not reserve_now then return true; end if;
  return (lesy_meter.lookup(actor,'reserve',ticket,null)->>'code')='ok';
end
$$;
revoke all on function lesy_meter.model_sample(uuid,uuid,boolean) from public, anon, authenticated, service_role;
grant execute on function lesy_meter.model_sample(uuid,uuid,boolean) to lesy_meter;
