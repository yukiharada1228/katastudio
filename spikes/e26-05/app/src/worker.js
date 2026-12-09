// E26-05 spike worker: a writer endpoint that keeps a checkable invariant.
// POST /write?pad=N  -> one D1 batch (= one transaction): 1 order + 3 items + counter += 1
// GET  /stats        -> counts and the invariant as seen by the running Worker
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === "POST" && url.pathname === "/write") {
      const pad = Number(url.searchParams.get("pad") ?? "64");
      const seq = Number(url.searchParams.get("seq") ?? "0");
      const blob = new Uint8Array(pad);
      for (let i = 0; i < pad; i++) blob[i] = (seq + i) & 0xff;
      const now = Date.now();
      const db = env.DB;
      await db.batch([
        db.prepare("INSERT INTO orders (seq, note, created_at) VALUES (?, ?, ?)").bind(seq, `order ${seq}`, now),
        db.prepare("INSERT INTO items (order_id, qty, data) VALUES (last_insert_rowid(), 1, ?)").bind(blob),
        db.prepare("INSERT INTO items (order_id, qty, data) SELECT order_id, 2, ? FROM items WHERE id = last_insert_rowid()").bind(blob),
        db.prepare("INSERT INTO items (order_id, qty, data) SELECT order_id, 3, ? FROM items WHERE id = last_insert_rowid()").bind(blob),
        db.prepare("UPDATE counters SET n = n + 1 WHERE name = 'orders'"),
      ]);
      return new Response("ok");
    }
    if (url.pathname === "/stats") {
      const r = await env.DB.prepare(
        "SELECT (SELECT count(*) FROM orders) AS orders, (SELECT count(*) FROM items) AS items, (SELECT n FROM counters WHERE name='orders') AS counter",
      ).first();
      return Response.json(r);
    }
    if (url.pathname === "/pragma") {
      const r = await env.DB.prepare(`PRAGMA ${url.searchParams.get("q")}`).all();
      return Response.json(r.results);
    }
    return new Response("not found", { status: 404 });
  },
};
