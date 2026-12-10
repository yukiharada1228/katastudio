import { TRPCError, initTRPC } from "@trpc/server";
import { ZodError } from "zod";
import type { TrpcContext } from "./context";
import { toTrpcFailure } from "./error-mapping";

type ApplicationErrorCause = {
  appCode?: unknown;
  code?: unknown;
  details?: unknown;
  params?: Record<string, unknown>;
};

export const t = initTRPC.context<TrpcContext>().create({
  errorFormatter({ shape, error }) {
    const internalError = error.code === "INTERNAL_SERVER_ERROR";
    // Internal causes include output validation and database errors. Their
    // details/params are server data, not public application error metadata.
    const applicationCause = error.cause as ApplicationErrorCause | undefined;
    const cause = internalError ? undefined : applicationCause;
    const inputValidationError = error.code === "BAD_REQUEST" && error.cause instanceof ZodError
      ? error.cause
      : undefined;
    const validationDetails: Record<string, string[]> = {};
    if (inputValidationError) {
      for (const issue of inputValidationError.issues) {
        const field = String(issue.path[0] ?? "input");
        (validationDetails[field] ??= []).push(issue.message);
      }
    }
    const applicationCode = inputValidationError
      ? "VALIDATION_ERROR"
      : typeof applicationCause?.appCode === "string"
        ? applicationCause.appCode
        : typeof cause?.code === "string"
          ? cause.code
          : undefined;
    const details = Object.keys(validationDetails).length > 0
      ? validationDetails
      : cause?.details;

    return {
      ...shape,
      message: internalError
        ? "An internal server error occurred."
        : inputValidationError
          ? (inputValidationError.issues[0]?.message ?? "Invalid input")
          : shape.message,
      data: {
        ...shape.data,
        // Diagnostics belong in the sanitized server log, including in dev.
        stack: undefined,
        ...(applicationCode ? { applicationCode } : {}),
        ...(details !== undefined ? { details } : {}),
        ...(cause?.params ? { params: cause.params } : {}),
      },
    };
  },
});

// Application failures thrown by use-cases become the shared error contract (error-mapping.ts).
const applicationErrors = t.middleware(async ({ next }) => {
  const result = await next();
  if (!result.ok) throw toTrpcFailure(result.error);
  return result;
});

export const publicProcedure = t.procedure.use(applicationErrors);

export const protectedProcedure = publicProcedure.use(({ ctx, next }) => {
  if (ctx.userId === null) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "Authentication credentials were not provided.",
    });
  }
  return next({ ctx: { ...ctx, userId: ctx.userId } });
});
