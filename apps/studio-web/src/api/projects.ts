// TanStack Query hooks of project.* (the only place the screens hold project server state).
import type { Project, ProcedureInput } from "@katastudio/control-contracts";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useApi } from "./context";

export const PROJECT_LIST_KEY = ["project.list"] as const;
/** Page size of the home list (the contract allows up to 100). */
export const PROJECT_PAGE_SIZE = 50;

export function useProjectList() {
  const api = useApi();
  return useInfiniteQuery({
    queryKey: PROJECT_LIST_KEY,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      api.call("project.list", pageParam === null ? { limit: PROJECT_PAGE_SIZE } : { limit: PROJECT_PAGE_SIZE, cursor: pageParam }, signal),
    getNextPageParam: (last) => last.nextCursor,
    select: (data) => ({
      projects: data.pages.flatMap((p) => p.items) satisfies Project[],
    }),
  });
}

export function useCreateProject() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ProcedureInput<"project.create">) => api.call("project.create", input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: PROJECT_LIST_KEY }),
  });
}

export function useRenameProject() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ProcedureInput<"project.rename">) => api.call("project.rename", input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: PROJECT_LIST_KEY }),
  });
}
