-- The resume a student uploads at set-up, kept privately so they can reuse it on interest lists.
ALTER TABLE app_user ADD COLUMN resume_key TEXT;
ALTER TABLE app_user ADD COLUMN resume_name TEXT;
ALTER TABLE app_user ADD COLUMN resume_size INTEGER;
