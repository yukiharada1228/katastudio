// Build of the web app (E38-02): bundle apps/web into dist/web. TSX is compiled by Vite's built-in transform with
// the automatic JSX runtime. The dev server, the API proxy and serving the bundle are E09-04.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  // No .env files are read: the web bundle carries no configuration value or secret.
  envDir: false,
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
