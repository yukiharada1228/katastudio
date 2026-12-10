// The API client of the Studio screens: typed calls of the management API contract (@katastudio/control-contracts,
// E04-04) over tRPC's non-batched HTTP shape (src/wire.ts there). Every response is checked against the contract
// before the UI sees it: a response that does not conform is an error, never data.
//
// Why not @trpc/client yet: it is typed by the server's AppRouter, which E04-03 defines. Until then this client is
// typed by the contract's procedure table and speaks the same wire format; E30-04 connects the real server and can
// swap in @trpc/client behind the same `ApiClient` interface (the screens only use `ApiClient` through TanStack Query).
import {
  buildRequest,
  checkResponse,
  type ApiError,
  type ErrorCode,
  type ProcedureInput,
  type ProcedureName,
  type ProcedureOutput,
} from "@katastudio/control-contracts";

export interface ApiClient {
  call<N extends ProcedureName>(name: N, input: ProcedureInput<N>, signal?: AbortSignal): Promise<ProcedureOutput<N>>;
}

/** An error response of the contract (fixed message, closed reason). */
export class ApiCallError extends Error {
  readonly code: ErrorCode;
  readonly reason: string;
  readonly httpStatus: number;
  readonly retryable: boolean;
  readonly requestId: string;
  readonly retryAfterMs: number | undefined;

  constructor(error: ApiError) {
    super(error.message);
    this.name = "ApiCallError";
    this.code = error.data.code;
    this.reason = error.data.reason;
    this.httpStatus = error.data.httpStatus;
    this.retryable = error.data.retryable;
    this.requestId = error.data.requestId;
    this.retryAfterMs = error.data.retryAfterMs;
  }
}

/** The server could not be reached, or answered something that is not the contract. */
export class ApiTransportError extends Error {
  readonly kind: "network" | "contract";
  constructor(kind: "network" | "contract", message: string) {
    super(message);
    this.name = "ApiTransportError";
    this.kind = kind;
  }
}

export interface ApiClientOptions {
  /** Origin of the Studio local server; the screens are served from it, so this is `location.origin`. */
  readonly baseUrl: string;
  /** The current session (from the launch token, src/api/session.ts), or null. */
  readonly session: () => string | null;
  /** Called when the server says the session is missing or no longer valid. */
  readonly onUnauthorized?: () => void;
  readonly fetch?: typeof fetch;
}

export function createApiClient(opts: ApiClientOptions): ApiClient {
  const doFetch = opts.fetch ?? ((req: Request) => fetch(req));
  return {
    async call<N extends ProcedureName>(name: N, input: ProcedureInput<N>, signal?: AbortSignal): Promise<ProcedureOutput<N>> {
      const request = buildRequest(opts.baseUrl, name, input, opts.session());
      let response: Response;
      try {
        response = await doFetch(signal ? new Request(request, { signal }) : request);
      } catch (e) {
        if (signal?.aborted) throw e;
        // The message is ours: fetch errors can name the URL, and nothing about the request goes to the screen.
        throw new ApiTransportError("network", "Studio could not be reached.");
      }
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        throw new ApiTransportError("contract", `The response to ${name} is not JSON.`);
      }
      const checked = checkResponse(name, response.status, body);
      if (!checked.ok) throw new ApiTransportError("contract", `The response to ${name} does not conform to the contract.`);
      if (checked.kind === "error") {
        const err = new ApiCallError(checked.error);
        if (err.code === "UNAUTHORIZED") opts.onUnauthorized?.();
        throw err;
      }
      return checked.data;
    },
  };
}

/** TanStack Query's retry policy: only what the contract marks retryable (429, 503) and network failures, twice. */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (failureCount >= 2) return false;
  if (error instanceof ApiCallError) return error.retryable;
  return error instanceof ApiTransportError && error.kind === "network";
}

/** Waits the server's retryAfterMs when given, otherwise 1 s, 2 s. */
export function retryDelay(failureCount: number, error: unknown): number {
  if (error instanceof ApiCallError && error.retryAfterMs !== undefined) return error.retryAfterMs;
  return 1000 * 2 ** failureCount;
}
