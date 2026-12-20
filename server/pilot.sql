-- Review only. A database owner must create and fund the singleton explicitly.
-- No default account, balance, row, automatic reset or client access.
create schema lesy_private;
revoke all on schema lesy_private from public;
create table lesy_private.pilot (
  singleton boolean primary key default true check (singleton),
  account uuid not null,
  request_limit integer not null check (request_limit between 1 and 50),
  ceiling_micros integer not null check (ceiling_micros between 1 and 1000000),
  reserved_micros integer not null default 0 check (reserved_micros between 0 and ceiling_micros),
  attempts uuid[] not null default '{}' check (cardinality(attempts) <= request_limit),
  active uuid
);
revoke all on lesy_private.pilot from public;
