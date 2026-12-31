-- Run once when upgrading to per-match handicap and tee confirmation. Safe to run again.
create table if not exists match_entries (
  match_id int not null references matches(id) on delete cascade,
  player_id int not null references players(id) on delete cascade,
  handicap_index numeric(4,1),
  tee_id text not null,
  override_note text not null default '',
  confirmed_by text not null,
  confirmed_at timestamptz not null default now(),
  primary key (match_id, player_id)
);

-- Keep a record of the tee for matches that already have scores.
insert into match_entries (match_id, player_id, handicap_index, tee_id, confirmed_by)
select m.id, p.id, p.handicap_index, p.tee_id, 'upgrade'
from matches m join players p on p.id in (m.p1_id, m.p2_id)
where m.strokes is not null and p.tee_id is not null
on conflict do nothing;
