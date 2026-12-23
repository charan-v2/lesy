-- AI-24. One owner migration on isolated staging. No callable adjustment API.
do $audit$
declare
  ticket constant uuid := 'c647fbec-a637-427b-9bb0-459ba4bbacea';
  balance int;
  held int;
  billed constant int := 2454;
begin
  select micros into strict balance from lesy_meter.pool where singleton for update;
  if balance <> 1980411 or balance is distinct from (select sum(micros) from lesy_meter.attempts)
     or exists(select from lesy_meter.attempts where state='pending')
     or (select count(*) from lesy_meter.attempts
         where started between '2026-12-22 18:35Z' and '2026-12-22 21:12Z') <> 1
  then raise exception 'Unexpected staging ledger snapshot'; end if;
  select micros into strict held from lesy_meter.attempts
    where id=ticket and started='2026-12-22 18:37:39.738617Z'
      and state='failed' and micros=320000 for update;

  create table lesy_meter.adjustments (
    attempt uuid primary key references lesy_meter.attempts(id),
    recorded timestamptz not null default clock_timestamp(),
    recorded_by name not null default current_user,
    original int not null,
    settled int not null check (settled >= 0 and settled < original),
    credited int generated always as (original-settled) stored,
    prior_pool int not null,
    evidence text not null
  );
  alter table lesy_meter.adjustments enable row level security;
  revoke all on lesy_meter.adjustments from public, anon, authenticated, service_role, lesy_meter;
  insert into lesy_meter.adjustments(attempt,original,settled,prior_pool,evidence)
  values(ticket,held,billed,balance,
    'OpenRouter Cohere length, 180 input / 1600 output, 2454 micros. Dedicated key snapshots in staging builds: dpl_8nKqJj18yPejcqenDj7g5fhFq3Jm 0, dpl_FU755KSRKCKQDkG95jw6iStyFMLD 2454, dpl_oacRMKyXV6EEnhVgXSrh3ugp6a3W 2454, dpl_8RinPpxxYpNzreCE2KDgAqhuESSP 2454.');
  update lesy_meter.pool set micros=balance-(held-billed) where singleton;
end
$audit$;
