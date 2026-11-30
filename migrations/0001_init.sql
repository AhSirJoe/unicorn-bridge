-- Project Bridge schema (BRD Section 6, adapted to the MVP seed data v3).
-- Collected tables: company, person, position, affiliation, role.
-- Student tables: app_user, profile, saved, interaction, interest, flag.
-- Operations: removal_request, speaker_candidate, title_class, setting, refresh_run, usage_event.
-- Never stored: Person.verification_note, Person.connection_degree_to_arthur.

CREATE TABLE company (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  one_liner TEXT,
  hq TEXT,
  sector TEXT,
  stage TEXT,
  last_round_size_musd REAL,
  last_round_date TEXT,            -- YYYY-MM or YYYY-Qn
  prior_round_size_musd REAL,
  total_raised_musd REAL,
  investors TEXT,
  valuation_busd REAL,             -- reported, USD billions
  prior_valuation_busd REAL,
  prior_valuation_date TEXT,
  source_url TEXT,
  data_source TEXT,
  last_verified TEXT,
  linkedin_url TEXT,
  cbs_lookup TEXT,
  cbs_people_found INTEGER,
  ats TEXT,
  ats_token TEXT,
  ats_api_url TEXT,
  ats_confidence TEXT,
  careers_page_url TEXT,
  open_roles_total INTEGER,
  open_nyc_business_roles INTEGER,
  ats_checked TEXT,
  roles_refreshed_at TEXT
);

CREATE TABLE person (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  linkedin_url TEXT,
  headline TEXT,
  cbs_program TEXT,
  cbs_class_year TEXT,
  profile_checked INTEGER NOT NULL DEFAULT 0,
  current_title TEXT,
  start_month TEXT,
  location TEXT,
  past_employers TEXT NOT NULL DEFAULT '[]', -- JSON array of names
  function TEXT,
  source TEXT,
  source_url TEXT,
  last_verified TEXT,
  opted_out INTEGER NOT NULL DEFAULT 0,
  opted_out_at TEXT
);

-- card_kind decides who appears: cbs (show_on_card = yes), peer (current CBS student),
-- speaker (spoke at a CBS event), hidden (everyone else).
CREATE TABLE position (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES person(id),
  company_id TEXT NOT NULL REFERENCES company(id),
  title TEXT,
  relationship TEXT,
  current INTEGER NOT NULL DEFAULT 1,
  show_on_card INTEGER NOT NULL DEFAULT 0,
  card_kind TEXT NOT NULL DEFAULT 'hidden',
  source_url TEXT,
  last_verified TEXT
);
CREATE INDEX position_company ON position(company_id);
CREATE INDEX position_person ON position(person_id);

CREATE TABLE affiliation (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES person(id),
  type TEXT NOT NULL,              -- Campus speaker | Club event speaker
  club TEXT,
  event_name TEXT,
  event_date TEXT,
  source_url TEXT,
  status TEXT NOT NULL DEFAULT 'approved' -- approved | pending
);

CREATE TABLE role (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES company(id),
  ats_posting_id TEXT,
  title_as_posted TEXT NOT NULL,
  function TEXT,
  business INTEGER NOT NULL DEFAULT 1,
  class_source TEXT,               -- seed | rules | ai | human
  job_type TEXT,
  seniority TEXT,
  location TEXT,
  pay_stated TEXT,
  pay_evidence TEXT,
  visa_stated TEXT NOT NULL DEFAULT 'Not stated',
  visa_evidence TEXT,
  posting_url TEXT,
  posted_date TEXT,
  source TEXT,
  first_seen TEXT,
  last_verified TEXT,
  closed_at TEXT
);
CREATE INDEX role_company ON role(company_id);
CREATE UNIQUE INDEX role_posting ON role(posting_url);

CREATE TABLE title_class (
  title_norm TEXT PRIMARY KEY,
  business INTEGER NOT NULL,
  function TEXT,
  source TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE speaker_candidate (
  id TEXT PRIMARY KEY,
  event_id TEXT,
  event_date TEXT,
  club TEXT,
  event_title TEXT,
  speaker_name TEXT,
  speaker_title TEXT,
  company_name TEXT,
  company_status TEXT,
  startup TEXT,
  company_id TEXT,
  decision TEXT,                   -- add_company | review | reject | approved
  reason TEXT,
  source TEXT,                     -- curated | feed
  created_at TEXT
);

CREATE TABLE app_user (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  first_name TEXT NOT NULL DEFAULT '',
  last_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE profile (
  user_id TEXT PRIMARY KEY REFERENCES app_user(id),
  program TEXT,
  class_year TEXT,
  target_functions TEXT NOT NULL DEFAULT '[]',
  job_types TEXT NOT NULL DEFAULT '[]',
  sectors TEXT NOT NULL DEFAULT '[]',
  needs_visa INTEGER NOT NULL DEFAULT 0,
  clubs TEXT NOT NULL DEFAULT '[]',
  past_employers TEXT NOT NULL DEFAULT '[]',
  background TEXT NOT NULL DEFAULT '',
  peer_opt_in INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE saved (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  company_id TEXT NOT NULL,
  stage TEXT NOT NULL,
  date_saved TEXT NOT NULL,
  stage_changed TEXT NOT NULL,
  UNIQUE (user_id, company_id)
);

CREATE TABLE interaction (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  company_id TEXT NOT NULL,
  type TEXT NOT NULL,
  captured_via TEXT NOT NULL,
  date TEXT NOT NULL,
  follow_up_due TEXT,
  note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX interaction_person ON interaction(person_id, date);
CREATE INDEX interaction_user ON interaction(user_id);

CREATE TABLE interest (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  company_id TEXT NOT NULL,
  resume_key TEXT,
  resume_name TEXT,
  resume_size INTEGER,
  consent INTEGER NOT NULL,
  joined TEXT NOT NULL,
  removed TEXT
);

CREATE TABLE flag (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  field TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Open',
  created TEXT NOT NULL,
  resolved TEXT
);

CREATE TABLE removal_request (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  linkedin_url TEXT,
  contact_email TEXT,
  note TEXT,
  person_id TEXT,
  status TEXT NOT NULL DEFAULT 'Open',
  created TEXT NOT NULL,
  resolved TEXT
);

CREATE TABLE setting (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
INSERT INTO setting (key, value) VALUES ('busy_threshold', '5');

CREATE TABLE refresh_run (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  status TEXT NOT NULL,
  summary TEXT
);

CREATE TABLE usage_event (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  type TEXT NOT NULL,
  person_id TEXT,
  at TEXT NOT NULL
);

CREATE TABLE import_run (
  id TEXT PRIMARY KEY,
  by_email TEXT NOT NULL,
  at TEXT NOT NULL,
  summary TEXT NOT NULL
);
