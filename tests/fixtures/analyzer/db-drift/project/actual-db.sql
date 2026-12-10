-- schema of the development DB as introspected (synthetic)
CREATE TABLE todos (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  legacy_flag INTEGER
);
