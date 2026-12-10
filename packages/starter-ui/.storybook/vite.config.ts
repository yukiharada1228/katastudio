// Vite config of the Storybook preview. CSS goes through postcss.config.mjs (Tailwind via @tailwindcss/postcss,
// ADR-032 (12)); design-tokens resolves to its source, as in the demo build (vite.config.ts).
import { fileURLToPath } from "node:url";
import type { UserConfig } from "vite";

export default {
  envDir: false,
  resolve: { alias: { "@katastudio/design-tokens": fileURLToPath(new URL("../../design-tokens/src/tokens.ts", import.meta.url)) } },
  server: { host: "127.0.0.1" },
  build: {
    rolldownOptions: {
      onwarn(warning, warn) {
        // "use client" in the design system's icon library only matters for server components; this is a client bundle.
        if (warning.code === "MODULE_LEVEL_DIRECTIVE") return;
        warn(warning);
      },
    },
  },
} satisfies UserConfig;
