// The Studio CSS entry first (ADR-032 (3)): the stories see the same layer order and theme CSS as the Studio screens.
import "@katastudio/studio-ui/studio.css";
import type { Preview } from "@storybook/react-vite";

const preview: Preview = {
  parameters: { layout: "padded" },
};

export default preview;
