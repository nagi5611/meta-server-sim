-- Platform users DB: 3D VRM catalog selection (lobby)
ALTER TABLE students ADD COLUMN selected_catalog_entry_id TEXT DEFAULT '';
ALTER TABLE teachers ADD COLUMN selected_catalog_entry_id TEXT DEFAULT '';