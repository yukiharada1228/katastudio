// Vite config of the Storybook preview. CSS goes through postcss.config.mjs (Tailwind via @tailwindcss/postcss,
// ADR-032 (12)).
import type { UserConfig } from "vite";

export default {
  envDir: false,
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
