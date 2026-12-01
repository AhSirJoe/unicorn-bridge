-- A student's own priority order for companies in their pipeline (NULL = not placed yet; shown first).
ALTER TABLE saved ADD COLUMN sort_order INTEGER;
