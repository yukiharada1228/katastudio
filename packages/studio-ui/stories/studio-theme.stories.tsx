// The Studio theme in light and dark, and the preview frame refusing a non-loopback URL (Storybook build of the E39-02
// test plan). No story loads a real preview: the frame only accepts a loopback URL on another origin (src/preview-url.ts).
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Heading } from "@astryxdesign/core/Heading";
import { PreviewFrame, StudioTheme } from "../src/index";

const meta = {
  title: "studio-ui/StudioTheme",
  component: StudioTheme,
  args: { children: null },
} satisfies Meta<typeof StudioTheme>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Light: Story = {
  render: () => (
    <StudioTheme mode="light">
      <Heading level={1}>Studio</Heading>
    </StudioTheme>
  ),
};

export const Dark: Story = {
  render: () => (
    <StudioTheme mode="dark">
      <Heading level={1}>Studio</Heading>
    </StudioTheme>
  ),
};

export const PreviewRefused: Story = {
  render: () => (
    <StudioTheme mode="light">
      <PreviewFrame src="https://example.invalid/" title="Preview" />
    </StudioTheme>
  ),
};
