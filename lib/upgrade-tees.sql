-- Run once on a database created before tee locking was added. Safe to run again.
alter table players add column if not exists tee_locked_at timestamptz;

-- Players who already have scores keep the tee they were playing from.
update players p set tee_locked_at = now()
where tee_locked_at is null and tee_id is not null
  and exists (select 1 from matches m where m.strokes is not null and p.id in (m.p1_id, m.p2_id));
