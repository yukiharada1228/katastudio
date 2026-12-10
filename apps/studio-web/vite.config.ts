// Build of the Studio screens (index.html -> dist/). The Studio local server (E19-01) serves dist/ on 127.0.0.1 or a
// fresh k<random>.localhost origin (docs/spikes/E40-03.md). Nothing here reaches an external host: no CDN, no
// analytics, no fonts from the network (the theme's fonts come from the installed package).
import { fileURLToPath } from "node:url";
import { defineConfig, type UserConfig } from "vite";

const pkg = (path: string): string => fileURLToPath(new URL(`../../packages/${path}`, import.meta.url));

/** Shared by the app build, the tests (vitest.config.ts) and Storybook (.storybook/vite.config.ts). */
export const sharedConfig = {
  envDir: false,
  resolve: {
    // The contract packages from their source (the same as tsconfig.json "paths"), so neither the build nor the tests
    // need their dist. Not the "source" export condition: the design system's packages define one too, and their
    // source is not meant to be bundled by consumers.
    alias: [
      { find: /^@katastudio\/control-contracts$/, replacement: pkg("control-contracts/src/index.ts") },
      { find: /^@katastudio\/control-contracts\/mocks$/, replacement: pkg("control-contracts/mocks/index.ts") },
      { find: /^@katastudio\/control-domain$/, replacement: pkg("control-domain/src/index.ts") },
      { find: /^@katastudio\/graph-contract$/, replacement: pkg("graph-contract/src/index.ts") },
    ],
    // control-contracts' mocks import msw from that package's own node_modules; one copy for the mocks and the tests.
    dedupe: ["msw", "react", "react-dom"],
  },
  server: { host: "127.0.0.1" },
  preview: { host: "127.0.0.1" },
} satisfies UserConfig;

export default defineConfig({
  ...sharedConfig,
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
