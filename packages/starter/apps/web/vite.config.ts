// Build (E38-02) and dev server (E09-04) of the web app. TSX is compiled by Vite's built-in transform with the
// automatic JSX runtime. `npm run dev` (scripts/dev.ts) starts this dev server next to the API and sets the ports.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const port = (name: string, fallback: number) => Number(process.env[name] ?? fallback);
const api = `http://127.0.0.1:${port("KATA_API_PORT", 8787)}`;

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  // No .env files are read: the web bundle carries no configuration value or secret.
  envDir: false,
  server: {
    // Loopback only (threat model T-28). scripts/dev.ts also forwards [::1] to this address.
    host: "127.0.0.1",
    port: port("KATA_WEB_PORT", 5173),
    strictPort: true,
    // Only "localhost", "*.localhost" and IP addresses are accepted in the Host header (no extra names), so a page
    // on another domain that resolves to 127.0.0.1 (DNS rebinding) is refused.
    allowedHosts: [],
    // Cross-origin requests only from loopback origins.
    cors: { origin: /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/ },
    // The API (wrangler dev) on the same origin as the page: the web code calls /api/trpc (E38-02).
    proxy: {
      "/api": { target: api },
      "/health": { target: api },
    },
  },
  build: {
    outDir: fileURLToPath(new URL("../../dist/web", import.meta.url)),
    emptyOutDir: true,
    sourcemap: false,
    rolldownOptions: {
      onwarn(warning, warn) {
        // "use client" in TanStack Query and React Router only matters for server components; this is a client bundle.
        if (warning.code === "MODULE_LEVEL_DIRECTIVE") return;
        warn(warning);
      },
    },
  },
});
