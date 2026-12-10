// Browser probe of the CSS layer order (ADR-032 (13)), next to the static check of the built CSS
// (scripts/check-css-layers.ts in `npm run build`). In Chromium, with the app's CSS entry loaded by the preview:
//  - a Tailwind utility on a plain element applies (utilities are generated and loaded);
//  - the design system's default style of a component beats Tailwind's preflight (astryx-base > base);
//  - a Tailwind utility given to a component through className beats the component's style (utilities > astryx-*).
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Heading } from "@astryxdesign/core/Heading";
import { expect, within } from "storybook/test";
import { AppTheme } from "../../../apps/web/src/ui/app-theme";

function LayerProbe() {
  return (
    <AppTheme mode="light">
      <div className="flex gap-2" data-testid="plain">
        <Heading level={2}>Default heading</Heading>
        <Heading level={2} className="font-normal">
          Utility heading
        </Heading>
      </div>
    </AppTheme>
  );
}

const meta = {
  title: "Quality probe/CSS layer order",
  component: LayerProbe,
} satisfies Meta<typeof LayerProbe>;

export default meta;
type Story = StoryObj<typeof meta>;

export const UtilitiesWinOverComponentStyles: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(getComputedStyle(canvas.getByTestId("plain")).display).toBe("flex");
    // Preflight resets headings to `font-weight: inherit` (400 here); the heading style of the theme is semibold.
    await expect(getComputedStyle(canvas.getByRole("heading", { name: "Default heading" })).fontWeight).toBe("600");
    await expect(getComputedStyle(canvas.getByRole("heading", { name: "Utility heading" })).fontWeight).toBe("400");
  },
};
