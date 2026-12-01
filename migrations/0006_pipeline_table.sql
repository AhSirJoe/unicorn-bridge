-- Pipeline as a smart table: one row per saved company, people nested under it.
-- contact: a student's own notes and (optional) stage override for one person they reached out to.
CREATE TABLE contact (
  user_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  company_id TEXT NOT NULL,
  stage TEXT,            -- NULL = follow what was logged; else 'Reached out' | 'Has responded' | 'Chat scheduled'
  note TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, person_id)
);
-- role_track: which open roles at a company the student cares about, and how far they got.
CREATE TABLE role_track (
  user_id TEXT NOT NULL,
  company_id TEXT NOT NULL,
  role_id TEXT NOT NULL,
  role_title TEXT NOT NULL, -- kept so the row still reads well after the posting closes
  status TEXT NOT NULL,     -- 'Interested' | 'Applied' | 'Interviewing' | 'Offer'
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, role_id)
);
CREATE INDEX idx_role_track_company ON role_track(company_id, status);
