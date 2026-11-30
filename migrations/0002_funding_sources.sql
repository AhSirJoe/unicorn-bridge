-- Where each funding figure came from, so the app can cite it.
ALTER TABLE company ADD COLUMN valuation_date TEXT;
ALTER TABLE company ADD COLUMN valuation_source_url TEXT;
ALTER TABLE company ADD COLUMN prior_round_label TEXT;
ALTER TABLE company ADD COLUMN prior_round_date TEXT;
ALTER TABLE company ADD COLUMN prior_round_source_url TEXT;

-- CBS history with a company: info sessions, HQ visits, treks (BRD: "the company's CBS history").
CREATE TABLE company_engagement (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES company(id),
  type TEXT NOT NULL,          -- Info session | HQ visit | Trek | Panel
  title TEXT NOT NULL,
  academic_year TEXT,          -- "2026–27"
  event_date TEXT,
  organizer TEXT,              -- e.g. CMC, Tech Club
  location TEXT,               -- On campus | Company HQ
  people TEXT NOT NULL DEFAULT '[]', -- JSON array of person ids who represented the company
  source_url TEXT,
  note TEXT
);
