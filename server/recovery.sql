-- Dedicated staging database only. Bind __OPERATOR_UUID__ once at migration.
create function lesy_meter.schema_recovery(actor uuid, ticket uuid, reserve_now boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  spent integer;
begin
  if actor is distinct from '__OPERATOR_UUID__'::uuid
    or ticket is distinct from 'c647fbec-a637-427b-9bb0-459ba4bbacea'::uuid
    or reserve_now is null then return false; end if;
  select micros into strict spent from lesy_meter.pool where singleton for update;
  if spent <> 320000 or (select count(*) from lesy_meter.attempts) <> 1
    or not exists (select from lesy_meter.attempts
       where id='5a21a57b-7fd0-4263-a073-85a1d62a223a' and state='failed' and micros=320000)
    then return false; end if;
  if not reserve_now then return true; end if;
  -- Same transaction, same singleton lock, same daily and aggregate limits.
  return (lesy_meter.lookup(actor,'reserve',ticket,null)->>'code')='ok';
end
$$;
revoke all on function lesy_meter.schema_recovery(uuid,uuid,boolean) from public, anon, authenticated, service_role;
grant execute on function lesy_meter.schema_recovery(uuid,uuid,boolean) to lesy_meter;
