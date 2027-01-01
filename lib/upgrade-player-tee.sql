-- Run once so a player can have their own default tee. Safe to run again.
alter table players add column if not exists default_tee_id text;
