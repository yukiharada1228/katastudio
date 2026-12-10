// The new-project form: empty, submitting, and after a failed submit. Fixed data; nothing is sent.
import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { MemoryRouter } from "react-router";
import { makeApiError } from "@katastudio/control-contracts";
import { StudioTheme } from "@katastudio/studio-ui";
import { ApiCallError } from "../src/api/client";
import { StudioLinks } from "../src/app/app";
import { NewProjectForm } from "../src/features/new-project/new-project-form";

const withStudio: Decorator = (Story) => (
  <StudioTheme mode="light">
    <MemoryRouter>
      <StudioLinks>
        <Story />
      </StudioLinks>
    </MemoryRouter>
  </StudioTheme>
);

const meta = {
  title: "studio-web/NewProject",
  component: NewProjectForm,
  decorators: [withStudio],
  args: { onSubmit: () => {}, isSubmitting: false, error: null },
} satisfies Meta<typeof NewProjectForm>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Submitting: Story = { args: { isSubmitting: true } };

export const Failed: Story = {
  args: { error: new ApiCallError(makeApiError("SERVICE_UNAVAILABLE", "unavailable", { requestId: "req_story_000002", path: "project.create" })) },
};
