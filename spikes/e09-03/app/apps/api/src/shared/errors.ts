// NEW (KataStudio, E09-03). VideoQ `apps/api/src/shared/errors.ts` is core/whole with a clean non-author
// check, but its history has a Co-authored-by trailer of an AI tool, whose treatment is still the owner's
// decision (E09-01 inventory 8.3). Only what `trpc/handlers/shared.ts` needs: ApplicationError -> status.
import { ApplicationError, type FailureKind } from "../application/errors";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly expose = true,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const statusOf: Record<FailureKind, number> = {
  validation: 400, too_large: 413, unauthorized: 401, forbidden: 403, not_found: 404, conflict: 409, unavailable: 503,
};

export function asApiError(error: unknown): ApiError | null {
  if (error instanceof ApiError) return error;
  if (!(error instanceof ApplicationError)) return null;
  return new ApiError(statusOf[error.kind], error.code, error.message, error.expose, error.details);
}
