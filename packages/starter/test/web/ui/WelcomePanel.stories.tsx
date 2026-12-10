// The welcome panel (starter-ui) under the app theme in light and in dark (E39-02-AT04). `npm run test:storybook`
// renders each story in Chromium and runs the accessibility check (axe, including color-contrast, `a11y.test:
// "error"` in .storybook/preview.ts) on the rendered page, so a theme change that makes the text unreadable in either
// mode fails. The play function checks that the mode really switched (data-theme on <html>, the surface color).
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { AppTheme, type ColorMode } from "../../../apps/web/src/ui/app-theme";
import { WelcomePanel } from "../../../apps/web/src/ui/welcome-panel";

interface Args {
  readonly mode: ColorMode;
  readonly title: string;
  readonly lead: string;
}

function ThemedWelcome({ mode, title, lead }: Args) {
  return (
    <AppTheme mode={mode}>
      <main className="min-h-48 bg-[var(--color-background-body)]">
        <WelcomePanel title={title} lead={lead} />
      </main>
    </AppTheme>
  );
}

const meta = {
  title: "UI/WelcomePanel",
  component: ThemedWelcome,
  args: { mode: "light", title: "Welcome", lead: "Your app is running. Its screens and features are added here as you build it." },
} satisfies Meta<typeof ThemedWelcome>;

export default meta;
type Story = StoryObj<typeof meta>;

const expectMode = async (canvasElement: HTMLElement, mode: "light" | "dark") => {
  await expect(within(canvasElement).getByRole("heading", { level: 1, name: "Welcome" })).toBeVisible();
  await expect(document.documentElement.getAttribute("data-theme")).toBe(mode);
  await expect(getComputedStyle(document.documentElement).colorScheme).toBe(mode);
};

export const Light: Story = {
  args: { mode: "light" },
  play: async ({ canvasElement }) => expectMode(canvasElement, "light"),
};

export const Dark: Story = {
  args: { mode: "dark" },
  play: async ({ canvasElement }) => expectMode(canvasElement, "dark"),
};
