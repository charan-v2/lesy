-- Dedicated production guest role. Set its password out of band in the
-- authorized secret manager; never store the credential in this migration.
create role lesy_meter_prod nologin noinherit nocreatedb nocreaterole nosuperuser nobypassrls;
grant usage on schema lesy_meter to lesy_meter_prod;
grant execute on function lesy_meter.network_key(), lesy_meter.guest(text,text,text,uuid), lesy_meter.lookup(uuid,text,uuid,int) to lesy_meter_prod;
