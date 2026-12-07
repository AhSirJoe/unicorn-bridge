-- Valuation step-up as PitchBook reports it: pre-money of the latest round ÷ post-money of the round before.
ALTER TABLE company ADD COLUMN step_up REAL;
-- Which rounds it compares and when, e.g. "Series B → Series C (Jan 2026)".
ALTER TABLE company ADD COLUMN step_up_rounds TEXT;
-- Where it came from, e.g. "PitchBook, checked Dec 6, 2026".
ALTER TABLE company ADD COLUMN step_up_source TEXT;
