-- E26-05 spike schema. Every write is one db.batch() (one transaction), so a consistent
-- snapshot always satisfies: counters.n = count(orders) and count(items) = 3 * count(orders).
CREATE TABLE orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seq INTEGER NOT NULL,
  note TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  qty INTEGER NOT NULL,
  data BLOB
);
CREATE INDEX items_order_id ON items(order_id);
CREATE TABLE counters (
  name TEXT PRIMARY KEY,
  n INTEGER NOT NULL
);
INSERT INTO counters (name, n) VALUES ('orders', 0);
CREATE TABLE vals (
  k TEXT PRIMARY KEY,
  i INTEGER,
  r REAL,
  t TEXT,
  b BLOB
);
