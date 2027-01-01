create table if not exists users (
  id serial primary key,
  username text not null unique,
  name text not null,
  password_hash text not null,
  role text not null check (role in ('admin','staff')),
  can_edit_scores boolean not null default false,
  can_allocate boolean not null default false,
  active boolean not null default true
);
create table if not exists courses (
  id serial primary key,
  name text not null,
  location text not null default '',
  holes jsonb not null,
  tees jsonb not null default '[]'
);
create table if not exists tournaments (
  id serial primary key,
  slug text not null unique,
  name text not null,
  start_date date not null,
  timezone text not null default 'Asia/Kolkata',
  course jsonb not null,            -- snapshot taken at creation
  settings jsonb not null,
  stage_windows jsonb not null default '{}',
  draw jsonb,                       -- draft knockout seed order (player ids)
  status text not null default 'setup' check (status in ('setup','pods','knockout','completed','archived')),
  champion_id int
);
create table if not exists pods (
  id serial primary key,
  tournament_id int not null references tournaments(id) on delete cascade,
  name text not null,
  tiebreak_order jsonb not null default '[]',
  unique (tournament_id, name)
);
create table if not exists players (
  id serial primary key,
  tournament_id int not null references tournaments(id) on delete cascade,
  name text not null,
  password_hash text not null,
  handicap_index numeric(4,1),
  hcp_verified boolean not null default false,
  hcp_note text not null default '',
  gender text not null default '',
  dob date,
  contact text not null default '',
  tee_id text,
  default_tee_id text,             -- organiser's choice for this player, overrides the tournament default
  tee_override_note text not null default '',
  tee_locked_at timestamptz,
  pod_id int references pods(id) on delete set null,
  check_in text not null default 'not_checked_in'
    check (check_in in ('not_checked_in','checked_in','on_course','no_show','withdrawn')),
  checked_in_at timestamptz,
  checked_in_by text,
  unique (tournament_id, name)
);
create table if not exists matches (
  id serial primary key,
  tournament_id int not null references tournaments(id) on delete cascade,
  stage text not null check (stage in ('pod','ko')),
  pod_id int references pods(id) on delete cascade,
  round int not null,
  slot int not null default 0,
  is_third_place boolean not null default false,
  p1_id int references players(id) on delete cascade,
  p2_id int references players(id) on delete cascade,
  scheduled_at timestamp,           -- course local time
  start_hole int not null default 1,
  primary_scorer_id int,
  status text not null default 'open' check (status in ('open','in_progress','submitted','verified')),
  result_type text not null default 'played' check (result_type in ('played','walkover','forfeit','concession')),
  winner_id int,                    -- null with status submitted/verified = halved
  result_text text not null default '',
  strokes jsonb,                    -- playing handicaps frozen at first entry
  card_received_at timestamptz,
  card_received_by text,
  updated_by text,
  updated_at timestamptz
);
create index if not exists matches_tournament on matches(tournament_id);
create table if not exists match_holes (
  match_id int not null references matches(id) on delete cascade,
  seq int not null,                 -- order of play; above the course length means sudden death
  p1 int,
  p2 int,
  conceded text check (conceded in ('p1','p2','halve')),
  updated_by text not null,
  updated_at timestamptz not null default now(),
  authors jsonb not null default '{}', -- who entered each score
  primary key (match_id, seq)
);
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
create table if not exists audit_log (
  id serial primary key,
  tournament_id int not null references tournaments(id) on delete cascade,
  match_id int,
  at timestamptz not null default now(),
  actor_role text not null,
  actor_name text not null,
  action text not null,
  hole int,
  old_value text,
  new_value text,
  note text not null default ''
);
create table if not exists sessions (
  token_hash text primary key,
  kind text not null check (kind in ('user','player')),
  ref_id int not null,
  expires_at timestamptz not null
);
create table if not exists login_failures (
  key text not null,
  at timestamptz not null default now()
);
