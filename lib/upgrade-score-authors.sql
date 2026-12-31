-- Run once so each score remembers who entered it. Safe to run again.
alter table match_holes add column if not exists authors jsonb not null default '{}';
