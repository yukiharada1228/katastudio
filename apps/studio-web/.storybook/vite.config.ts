// Vite config of the Storybook preview: the app's resolution (contract packages from source) without its build
// output settings. CSS goes through postcss.config.mjs (Tailwind via @tailwindcss/postcss, ADR-032 (12)).
import type { UserConfig } from "vite";
import { sharedConfig } from "../vite.config.ts";

export default {
  ...sharedConfig,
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
