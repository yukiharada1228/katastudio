// The CSS entry first (ADR-032 (3)): the stories see the same layer order and theme CSS as the generated app.
import "../src/app.css";
import type { Preview } from "@storybook/react-vite";

const preview: Preview = {
  parameters: { layout: "padded" },
};

export default preview;
