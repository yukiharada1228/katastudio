// The welcome panel under the app theme, in light and dark (Storybook build of the E39-02 test plan).
import type { Meta, StoryObj } from "@storybook/react-vite";
import { AppTheme } from "../src/app-theme";
import { WelcomePanel } from "../src/welcome-panel";

const meta = {
  title: "starter-ui/WelcomePanel",
  component: WelcomePanel,
  args: { title: "Welcome", lead: "Your app is running." },
} satisfies Meta<typeof WelcomePanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Light: Story = {
  render: (args) => (
    <AppTheme mode="light">
      <WelcomePanel {...args} />
    </AppTheme>
  ),
};

export const Dark: Story = {
  render: (args) => (
    <AppTheme mode="dark">
      <WelcomePanel {...args} />
    </AppTheme>
  ),
};
