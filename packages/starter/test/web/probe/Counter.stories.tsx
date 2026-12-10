// Storybook story of the web quality probe. `npm run test:storybook` runs it in Chromium (addon-vitest,
// @vitest/browser-playwright): the play function and the accessibility check (addon-a11y, `a11y.test: "error"`
// in .storybook/preview.ts) must pass. It also checks that Tailwind utilities reach the page through PostCSS.
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { Counter } from "./Counter";

const meta = {
  title: "Quality probe/Counter",
  component: Counter,
  args: { label: "Seats", initial: 0, max: 3 },
} satisfies Meta<typeof Counter>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const CountsToTheMaximum: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole("button", { name: "Add one" });
    for (let i = 0; i < 3; i += 1) await userEvent.click(button);
    await expect(canvas.getByRole("status", { name: "Seats" })).toHaveTextContent("3");
    await expect(button).toBeDisabled();
  },
};

export const TailwindThroughPostcss: Story = {
  play: async ({ canvasElement }) => {
    const label = within(canvasElement).getByText("Seats");
    // `font-bold` and `flex` only apply when @tailwindcss/postcss generated the utilities.
    await expect(getComputedStyle(label).fontWeight).toBe("700");
    await expect(getComputedStyle(label.parentElement ?? label).display).toBe("flex");
  },
};
