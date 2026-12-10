// Starts the bundled Worker in workerd (Miniflare) with an in-memory D1 that has the spike's
// migrations applied, via the extracted VideoQ fixture. Outbound fetches are refused and counted.
import { readFileSync } from "node:fs";
import { createD1Fixture } from "../app/apps/api/test/persistence/d1-fixture";

// Test-only values (not secrets): a fixed auth secret and a fixed 32-byte AES key.
export const TEST_BINDINGS = {
  BETTER_AUTH_SECRET: "spike-test-only-auth-secret-0123456789abcdef",
  BETTER_AUTH_URL: "http://127.0.0.1",
  USER_SECRET_KEY: "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff",
};

export async function startWorker() {
  const script = readFileSync(new URL("../.bundle/worker.js", import.meta.url), "utf8");
  const fixture = await createD1Fixture({ worker: { script, bindings: TEST_BINDINGS } });
  const origin = fixture.origin!;
  return {
    ...fixture,
    fetch: (path: string, init?: RequestInit) => fetch(new URL(path, origin), init),
  };
}
