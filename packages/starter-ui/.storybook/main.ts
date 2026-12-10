// Storybook 10 of starter-ui (E39-02 test plan: "both UI packages build their Storybook"). React + Vite, the same
// major as the generated app's Storybook (packages/starter/.storybook). Telemetry and the "what's new" notifications
// are off; nothing leaves the PC (ADR-050). `npm run build` runs `storybook build` after the CSS checks.
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { StorybookConfig } from "@storybook/react-vite";

// npm installs the framework under this package's node_modules while `storybook` is hoisted to the root, so the
// framework is named by its absolute directory (Storybook's monorepo pattern) rather than by its package name.
const framework = dirname(fileURLToPath(import.meta.resolve("@storybook/react-vite/package.json")));

const config: StorybookConfig = {
  stories: ["../stories/**/*.stories.@(ts|tsx)"],
  framework: {
    name: framework as "@storybook/react-vite",
    // Own Vite config: the demo build's root/outDir must not apply to the Storybook preview.
    options: { builder: { viteConfigPath: ".storybook/vite.config.ts" } },
  },
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
};

export default config;
