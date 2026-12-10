/* global URL, console, process, document, getComputedStyle -- a Node script; `probe` runs in the page */
// E39-02 test plan (edge), a recorded manual probe in a real browser: the Studio demo (studio-ui dist, dark) embeds
// the generated-app demo (starter-ui dist, light) in the preview frame on another loopback origin; both themes show
// at once and neither document's CSS reaches the other. Not in CI: it borrows Playwright and its Chromium from
// packages/starter (`npm ci` and `npx playwright install chromium` there), which the root workspaces do not install.
//   npm run build -w packages/studio-ui && npm run build -w packages/starter-ui
//   node packages/studio-ui/scripts/probe-preview-isolation.mjs
// Serves both dist folders on 127.0.0.1 (ephemeral ports) and fails on any request to another host.
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { join, extname } from "node:path";
import { createRequire } from "node:module";

const repo = join(import.meta.dirname, "../../..");
const require = createRequire(join(repo, "packages/starter/package.json"));
const { chromium } = require("playwright");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2" };
const serve = (dir) =>
  new Promise((res) => {
    const s = createServer((req, rsp) => {
      const path = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
      const p = join(dir, path === "/" ? "index.html" : path);
      if (!p.startsWith(dir)) return rsp.writeHead(403).end();
      if (!existsSync(p)) return rsp.writeHead(404).end();
      rsp.writeHead(200, { "content-type": TYPES[extname(p)] ?? "application/octet-stream" }).end(readFileSync(p));
    });
    s.listen(0, "127.0.0.1", () => res(s));
  });
const studio = await serve(join(repo, "packages/studio-ui/dist"));
const app = await serve(join(repo, "packages/starter-ui/dist"));
const appUrl = `http://127.0.0.1:${app.address().port}/?mode=light`;
const studioUrl = `http://127.0.0.1:${studio.address().port}/?mode=dark&preview=${encodeURIComponent(appUrl)}`;
const browser = await chromium.launch();
const page = await browser.newPage();
const external = [];
page.on("request", (r) => { if (!r.url().startsWith("http://127.0.0.1:")) external.push(r.url()); });
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.goto(studioUrl);
const frameEl = await page.waitForSelector("iframe[title=Preview]");
const frame = await frameEl.contentFrame();
await frame.waitForSelector("h1");
const probe = () => ({
  dataTheme: document.documentElement.getAttribute("data-theme"),
  astryxTheme: document.documentElement.getAttribute("data-astryx-theme"),
  colorScheme: getComputedStyle(document.documentElement).colorScheme,
  surface: getComputedStyle(document.documentElement).getPropertyValue("--color-background-surface").trim(),
  h1Color: getComputedStyle(document.querySelector("h1")).color,
  sheets: [...document.styleSheets].map((s) => s.href ?? "inline").map((h) => h.replace(/^http:\/\/127\.0\.0\.1:\d+/, "")),
});
const result = { studio: await page.evaluate(probe), preview: await frame.evaluate(probe), external, consoleErrors: errors };
console.log(JSON.stringify(result, null, 2));
await browser.close();
studio.close();
app.close();
const ok = result.studio.dataTheme === "dark" && result.preview.dataTheme === "light" && result.studio.colorScheme === "dark" && result.preview.colorScheme === "light" && result.studio.h1Color !== result.preview.h1Color && external.length === 0;
console.log(ok ? "OK: separate themes, no interference" : "FAIL");
process.exit(ok ? 0 : 1);
