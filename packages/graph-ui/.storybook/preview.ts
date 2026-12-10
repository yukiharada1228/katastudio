// The graph view's CSS (React Flow's structural CSS in the `components` layer, plus the view's own rules).
import "../src/graph-ui.css";
import type { Preview } from "@storybook/react-vite";

const preview: Preview = {
  parameters: { layout: "padded" },
};

export default preview;
