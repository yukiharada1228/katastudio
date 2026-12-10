// The extracted repositories use the ambient `D1Database` type (VideoQ generates it with `wrangler types`).
// Node-side tests get it from the experimental Workers types that Miniflare's getD1Database() returns.
type D1Database = import("@cloudflare/workers-types/experimental").D1Database;
type D1PreparedStatement = import("@cloudflare/workers-types/experimental").D1PreparedStatement;
