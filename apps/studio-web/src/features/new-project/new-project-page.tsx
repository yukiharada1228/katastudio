// The new-project route: project.create with one idempotency key per request content, so a double submit or a
// resubmit after a failure creates the project once.
import type { ReactNode } from "react";
import { useNavigate } from "react-router";
import { useIdempotencyKeys } from "../../api/idempotency";
import { useCreateProject } from "../../api/projects";
import type { HomeLocationState } from "../home/home-page";
import { NewProjectForm, type NewProjectRequest } from "./new-project-form";

export function NewProjectPage(): ReactNode {
  const create = useCreateProject();
  const keys = useIdempotencyKeys();
  const navigate = useNavigate();

  const onSubmit = (request: NewProjectRequest): void => {
    const idempotencyKey = keys.keyFor(JSON.stringify(request));
    create.mutate(
      { ...request, idempotencyKey },
      {
        onSuccess: () => {
          keys.reset();
          void navigate("/", { state: { created: true } satisfies HomeLocationState });
        },
      },
    );
  };

  return <NewProjectForm onSubmit={onSubmit} isSubmitting={create.isPending} error={create.error} />;
}
