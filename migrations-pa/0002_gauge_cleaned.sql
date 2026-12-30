-- The day a rain gauge was last cleaned. Mismatches up to that day no longer count as a problem.
ALTER TABLE stations ADD COLUMN gauge_cleaned_on TEXT;
