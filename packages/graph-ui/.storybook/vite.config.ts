// Vite config of the Storybook preview. The graph contract is read from its source (as in typecheck and the tests),
// so Storybook does not depend on a prior build of graph-contract. The stories read the analyzer fixture goldens from
// tests/fixtures (outside this package) as JSON data.
import { fileURLToPath } from "node:url";
import type { UserConfig } from "vite";

export default {
  envDir: false,
  resolve: {
    alias: { "@katastudio/graph-contract": fileURLToPath(new URL("../../graph-contract/src/index.ts", import.meta.url)) },
  },
  server: {
    host: "127.0.0.1",
    fs: { allow: [fileURLToPath(new URL("../../..", import.meta.url))] },
  },
  worker: { format: "es" },
  build: {
    rolldownOptions: {
      onwarn(warning, warn) {
        // "use client" (@xyflow/react) and "use no memo" (react-compiler-runtime) only matter for server components and
        // the React Compiler; this is a client bundle.
        if (warning.code === "MODULE_LEVEL_DIRECTIVE") return;
        warn(warning);
      },
    },
  },
} satisfies UserConfig;
