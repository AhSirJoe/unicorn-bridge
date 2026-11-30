-- Team size as a LinkedIn-style band ("51-200"), with where it came from and when.
ALTER TABLE company ADD COLUMN headcount_band TEXT;
ALTER TABLE company ADD COLUMN headcount_source_url TEXT;
ALTER TABLE company ADD COLUMN headcount_as_of TEXT;
