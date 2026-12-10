// Build of the demo page (demo/index.html): the welcome panel under the app theme with the CSS entry, built the way
// the generated app builds it (Vite's own TSX transform, Tailwind through PostCSS: postcss.config.mjs). `npm run
// build` then checks the CSS layer order of the output (scripts/check-css-layers.ts).
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  root: fileURLToPath(new URL("demo", import.meta.url)),
  envDir: false,
  // design-tokens' source, as the generated app has it (a copy next to the UI files).
  resolve: { alias: { "@katastudio/design-tokens": fileURLToPath(new URL("../design-tokens/src/tokens.ts", import.meta.url)) } },
  build: {
    outDir: fileURLToPath(new URL("dist", import.meta.url)),
    emptyOutDir: true,
    sourcemap: false,
    rolldownOptions: {
      onwarn(warning, warn) {
        // "use client" in the design system's icon library only matters for server components; this is a client bundle.
        if (warning.code === "MODULE_LEVEL_DIRECTIVE") return;
        warn(warning);
      },
    },
  },
});
