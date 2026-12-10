// The home screen's states (UX-05): loading, error with retry, empty with the create action, a list (with a
// 100-character name and more pages), and the screen without a session. Fixed data; nothing is fetched.
import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { MemoryRouter } from "react-router";
import { ApiCallError } from "../src/api/client";
import { makeApiError, type Project } from "@katastudio/control-contracts";
import { StudioTheme } from "@katastudio/studio-ui";
import { StudioLinks } from "../src/app/app";
import { SessionRequired } from "../src/app/session-required";
import { HomeView } from "../src/features/home/home-view";

const withStudio: Decorator = (Story) => (
  <StudioTheme mode="light">
    <MemoryRouter>
      <StudioLinks>
        <Story />
      </StudioLinks>
    </MemoryRouter>
  </StudioTheme>
);

const T0 = Date.UTC(2026, 11, 1);
const project = (n: number, over: Partial<Project> = {}): Project => ({
  projectId: `project-${n}`,
  name: `Project ${n}`,
  templateVersion: "0.1.0",
  initialization: { state: "ready" },
  createdAt: T0 - n * 3_600_000,
  updatedAt: T0 - n * 3_600_000,
  ...over,
});

const noop = (): void => {};
const rename = (): Promise<void> => Promise.resolve();

const meta = {
  title: "studio-web/Home",
  component: HomeView,
  decorators: [withStudio],
  args: { state: { kind: "loading" }, onRename: rename },
} satisfies Meta<typeof HomeView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Loading: Story = {};

export const LoadFailed: Story = {
  args: {
    state: {
      kind: "error",
      error: new ApiCallError(makeApiError("SERVICE_UNAVAILABLE", "unavailable", { requestId: "req_story_000001", path: "project.list" })),
      onRetry: noop,
      isRetrying: false,
    },
  },
};

export const Empty: Story = {
  args: { state: { kind: "ready", projects: [], hasMore: false, onLoadMore: noop, isLoadingMore: false, loadMoreError: null, refreshError: null, onRetry: noop, isRetrying: false } },
};

export const List: Story = {
  args: {
    notice: "プロジェクトを作成しました。準備が終わるまで少し時間がかかります。",
    state: {
      kind: "ready",
      projects: [
        project(1, { initialization: { state: "running" } }),
        project(2, { name: "とても長いプロジェクト名".repeat(9).slice(0, 100) }),
        project(3, { initialization: { state: "failed", failure: "dependency_install_failed" } }),
        project(4),
      ],
      hasMore: true,
      onLoadMore: noop,
      isLoadingMore: false,
      loadMoreError: null,
      refreshError: null,
      onRetry: noop,
      isRetrying: false,
    },
  },
};

/** A re-read failed: the last list read stays, with the error and retry above it (AT04 / UX-05). */
export const RefreshFailed: Story = {
  args: {
    state: {
      kind: "ready",
      projects: [project(1), project(2)],
      hasMore: false,
      onLoadMore: noop,
      isLoadingMore: false,
      loadMoreError: null,
      refreshError: new ApiCallError(makeApiError("SERVICE_UNAVAILABLE", "unavailable", { requestId: "req_story_000002", path: "project.list" })),
      onRetry: noop,
      isRetrying: false,
    },
  },
};

export const WithoutSession: Story = {
  render: () => <SessionRequired />,
};
