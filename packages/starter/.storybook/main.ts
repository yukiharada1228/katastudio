// Storybook 10 for the web app (E38-03): React + Vite, with the docs, accessibility and Vitest addons.
// Telemetry and the "what's new" notifications are off here. The daily update check of `storybook dev` is not
// covered by these options: the npm script turns it off with --no-version-updates. Nothing leaves the PC (ADR-050).
import type { StorybookConfig } from "@storybook/react-vite";

const config: StorybookConfig = {
  stories: ["../apps/web/src/**/*.stories.@(ts|tsx)", "../test/web/**/*.stories.@(ts|tsx)"],
  addons: ["@storybook/addon-docs", "@storybook/addon-a11y", "@storybook/addon-vitest"],
  framework: {
    name: "@storybook/react-vite",
    // The preview has its own Vite config: no API proxy and no production build options of the app.
    options: { builder: { viteConfigPath: ".storybook/vite.config.ts" } },
  },
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
};

export default config;
