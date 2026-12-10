// The app's CSS entry first (ADR-032 (3)): the stories see the same layer order and theme CSS as the app.
import "../apps/web/src/ui/app.css";
import type { Preview } from "@storybook/react-vite";

const preview: Preview = {
  tags: ["autodocs"],
  parameters: {
    layout: "padded",
    // A story with an accessibility violation fails `npm run test:storybook` (addon-a11y with addon-vitest).
    a11y: { test: "error" },
  },
};

export default preview;
