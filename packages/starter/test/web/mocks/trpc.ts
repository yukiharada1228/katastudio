// MSW handlers for the tRPC endpoint (E38-06, ADR-031): answer the web code's own tRPC client (httpBatchLink on
// /api/trpc) per procedure, in the wire format of @trpc/server (a batch is an array with one entry per procedure;
// an error entry carries `data.code` and `data.httpStatus`, as packages/platform/trpc/init.ts formats them).
//
// They live under test/web/, not apps/web/src/mocks/: apps/web/src is the "web" layer of architecture/rules.json,
// whose allowed packages do not include msw (a devDependency used by tests only).
import { delay, http, HttpResponse, type HttpHandler } from "msw";

export interface TrpcErrorSpec {
  /** tRPC error code (`NOT_FOUND`, `INTERNAL_SERVER_ERROR`, …) or an application code the server exposes. */
  readonly code: string;
  readonly httpStatus: number;
  readonly message: string;
}

/** What a procedure answers: data, or an error in the tRPC error contract. */
export type ProcedureResult = { readonly data: unknown } | { readonly error: TrpcErrorSpec };

/** Answers one procedure call; `input` is the decoded input of that call (undefined without input). */
export type ProcedureResolver = (input: unknown) => ProcedureResult | Promise<ProcedureResult>;

export interface TrpcHandlerOptions {
  /** Holds every response this long (milliseconds, or "infinite" to never answer), for loading states. */
  readonly delayMs?: number | "infinite";
}

const ENDPOINT = "*/api/trpc/:procedures";

/** A successful procedure result. */
export const ok = (data: unknown): ProcedureResult => ({ data });

/** A failed procedure result in the tRPC error contract. */
export const trpcError = (code: string, httpStatus: number, message: string = code): ProcedureResult => ({
  error: { code, httpStatus, message },
});

function decodeInputs(url: URL, body: unknown, count: number): unknown[] {
  const query = url.searchParams.get("input");
  const raw: unknown = query === null ? body : JSON.parse(query);
  if (url.searchParams.get("batch") !== "1") return [raw];
  const byIndex = (raw ?? {}) as Record<string, unknown>;
  return Array.from({ length: count }, (_, i) => byIndex[String(i)]);
}

function entry(procedure: string, result: ProcedureResult): Record<string, unknown> {
  if ("data" in result) return { result: { data: result.data } };
  const { code, httpStatus, message } = result.error;
  return { error: { message, code: -32000, data: { code, httpStatus, path: procedure } } };
}

/**
 * MSW handlers for GET (queries) and POST (mutations) on /api/trpc. A procedure without a resolver answers
 * NOT_FOUND, as the server does. The HTTP status is that of the results when they agree, and 207 when they differ.
 */
export function trpcHandlers(resolvers: Readonly<Record<string, ProcedureResolver>>, options: TrpcHandlerOptions = {}): HttpHandler[] {
  const resolve = async ({ request, params }: { request: Request; params: Record<string, string | readonly string[] | undefined> }) => {
    if (options.delayMs !== undefined) await delay(options.delayMs);
    const url = new URL(request.url);
    const procedures = decodeURIComponent(String(params.procedures)).split(",");
    const body: unknown = request.method === "POST" ? await request.json() : undefined;
    const inputs = decodeInputs(url, body, procedures.length);
    const results = await Promise.all(
      procedures.map(async (procedure, i) => {
        const resolver = Object.hasOwn(resolvers, procedure) ? resolvers[procedure] : undefined;
        return resolver === undefined ? trpcError("NOT_FOUND", 404, `No procedure "${procedure}".`) : resolver(inputs[i]);
      }),
    );
    const statuses = new Set(results.map((r) => ("data" in r ? 200 : r.error.httpStatus)));
    const status = statuses.size === 1 ? ([...statuses][0] ?? 200) : 207;
    const entries = procedures.map((procedure, i) => entry(procedure, results[i] ?? ok(null)));
    return HttpResponse.json(url.searchParams.get("batch") === "1" ? entries : entries[0], { status });
  };
  return [http.get(ENDPOINT, resolve), http.post(ENDPOINT, resolve)];
}
