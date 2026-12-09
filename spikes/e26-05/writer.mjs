// E26-05 spike: keep writing through the running `wrangler dev` Worker until <stopfile> exists.
// usage: node writer.mjs <baseUrl> <stopfile> [concurrency=4] [pad=64]
// Prints one JSON line at the end: {ok, failed, seconds, per_sec, firstError}
import { existsSync } from "node:fs";

const [base, stopFile, conc = "4", pad = "64"] = process.argv.slice(2);
let ok = 0, failed = 0, seq = 0, firstError = null;
const t0 = performance.now();
async function loop() {
  while (!existsSync(stopFile)) {
    const s = seq++;
    try {
      const r = await fetch(`${base}/write?seq=${s}&pad=${pad}`, { method: "POST" });
      const body = await r.text();
      if (r.ok) ok++;
      else {
        failed++;
        firstError ??= `${r.status} ${body.slice(0, 200)}`;
      }
    } catch (e) {
      failed++;
      firstError ??= String(e).slice(0, 200);
    }
  }
}
await Promise.all(Array.from({ length: Number(conc) }, loop));
const seconds = (performance.now() - t0) / 1000;
console.log(JSON.stringify({ ok, failed, seconds: +seconds.toFixed(1), per_sec: Math.round(ok / seconds), firstError }));
