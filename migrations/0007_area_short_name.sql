-- The code names the database of an area. Areas added in the app take a spare database, so what people see is kept apart.
ALTER TABLE protected_areas ADD COLUMN short TEXT;
UPDATE protected_areas SET short = code;
