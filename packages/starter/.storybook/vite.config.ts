// Vite config of the Storybook preview and of its browser tests (vitest.storybook.config.ts).
// CSS goes through postcss.config.mjs (Tailwind via @tailwindcss/postcss, ADR-032 (12)).
import react from "@vitejs/plugin-react-swc";
import type { UserConfig } from "vite";

export default {
  plugins: [react({ disableOxcRecommendation: true })],
  server: { host: "127.0.0.1" },
} satisfies UserConfig;
