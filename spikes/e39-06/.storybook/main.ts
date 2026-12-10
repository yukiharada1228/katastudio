import type { StorybookConfig } from '@storybook/react-vite';

// Storybook 10 consumer setup for Astryx (no upstream recipe exists; this is what E39-06 measured).
// The Vite builder reads ../vite.config.ts, so the PostCSS path, the SWC React plugin and the
// `./entry.css` alias are the same as the app.
const config: StorybookConfig = {
  stories: ['../src/**/*.stories.tsx'],
  addons: [],
  framework: { name: '@storybook/react-vite', options: {} },
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
};

export default config;
