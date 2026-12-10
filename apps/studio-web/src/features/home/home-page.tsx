// The home route: the project list from the management API (project.list), rename (project.rename).
import type { Project } from "@katastudio/control-contracts";
import type { ReactNode } from "react";
import { useLocation } from "react-router";
import { useIdempotencyKeys } from "../../api/idempotency";
import { useProjectList, useRenameProject } from "../../api/projects";
import { HomeView, type HomeState } from "./home-view";

/** Navigation state set by the new-project screen after a successful create. */
export interface HomeLocationState {
  readonly created?: boolean;
}

export function HomePage(): ReactNode {
  const list = useProjectList();
  const rename = useRenameProject();
  const keys = useIdempotencyKeys();
  const location = useLocation();
  const created = (location.state as HomeLocationState | null)?.created === true;

  let state: HomeState;
  if (list.isPending) state = { kind: "loading" };
  else if (list.isError && list.data === undefined)
    state = { kind: "error", error: list.error, onRetry: () => void list.refetch(), isRetrying: list.isFetching };
  else
    state = {
      kind: "ready",
      projects: list.data?.projects ?? [],
      hasMore: list.hasNextPage,
      onLoadMore: () => void list.fetchNextPage(),
      isLoadingMore: list.isFetchingNextPage,
      loadMoreError: list.isFetchNextPageError ? list.error : null,
    };

  const onRename = async (project: Project, name: string): Promise<void> => {
    const idempotencyKey = keys.keyFor(JSON.stringify(["rename", project.projectId, name]));
    await rename.mutateAsync({ projectId: project.projectId, name, idempotencyKey });
    keys.reset();
  };

  return <HomeView state={state} onRename={onRename} notice={created ? "プロジェクトを作成しました。準備が終わるまで少し時間がかかります。" : null} />;
}
