// Storybook 10 of the Studio screens: each home state and the new-project form, rendered from their view components
// with fixed data (no server, no network). Telemetry and the "what's new" notifications are off; nothing leaves the
// PC (ADR-050). `npm run build` runs `storybook build` after the app build, as in packages/studio-ui.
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
    // Own Vite config: the app build's outDir must not apply to the Storybook preview.
    options: { builder: { viteConfigPath: ".storybook/vite.config.ts" } },
  },
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
};

export default config;
