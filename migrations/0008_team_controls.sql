-- Team console: take a company off the student pages without deleting it.
ALTER TABLE company ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;
-- A valuation that is a press estimate (e.g. Calcalist), not a company disclosure. Shown with "est.".
ALTER TABLE company ADD COLUMN valuation_estimate INTEGER NOT NULL DEFAULT 0;
-- Which company an event is about (company page views, LinkedIn opens), for the CMC's top-of-funnel count.
ALTER TABLE usage_event ADD COLUMN company_id TEXT;
CREATE INDEX IF NOT EXISTS idx_usage_event_company ON usage_event (company_id, at);
