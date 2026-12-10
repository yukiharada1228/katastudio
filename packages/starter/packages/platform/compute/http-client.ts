// HTTP client of the optional Python compute service (E11-02, ADR-009, design doc §6.1). Technical base, no
// business logic: a module's inference adapter (packages/modules/<ctx>/adapters/) calls an operation of its
// generated client (scripts/compute/generate-client.ts) through `callCompute` and maps the result to its port.
//
// - The service runs on this PC (ADR-050): the base URL must be http on a loopback address (127.0.0.0/8, [::1],
//   localhost), without credentials, query or fragment. Anything else is `not-configured`, so a wrong setting
//   cannot send business data off the machine. No URL at all is also `not-configured`: the app runs without Python.
// - Every call has a deadline (`timeoutMs`, default 5 s) that covers the connection, the headers and the body.
// - The request body is checked against the operation's request schema before it is sent, and the response
//   against the response schema (Zod, generated from openapi.json) before it is returned. A response outside the
//   contract (shape, status, content type, size) is `contract-violation`: the caller must not store anything.
// - Redirects are not followed (`redirect: "manual"`): a 3xx is `contract-violation`.
// - Failures carry no service message, stack, input or URL: they are values the caller maps to its own failures.
//   The service only ever receives the request body; it gets no binding, credential or callback (DB-12).
import type { z } from "zod";
import { err, ok, type Result } from "../../shared/result";

export const DEFAULT_COMPUTE_TIMEOUT_MS = 5_000;
/** A summary is ~100 bytes; anything near this is not a response of the contract. */
export const DEFAULT_COMPUTE_MAX_RESPONSE_BYTES = 1_048_576;

/** Error codes the service may answer for input it does not accept (its ErrorBody.code, ADR-009 (2)). */
export type ComputeRejection = "validation_error" | "computation_error" | "payload_too_large";

export type ComputeFailure =
  /** No compute URL, or one that is not http on a loopback address. */
  | { readonly kind: "not-configured" }
  /** The connection failed (service not started, port closed, reset). */
  | { readonly kind: "unreachable" }
  /** No complete response within the deadline. */
  | { readonly kind: "timeout" }
  /** The service refused the input (413 / 422 in the error shape), or the input failed the request schema here. */
  | { readonly kind: "rejected"; readonly code: ComputeRejection }
  /** The service failed (5xx). */
  | { readonly kind: "service-error"; readonly status: number }
  /** The response is outside the contract: not stored, not trusted. */
  | { readonly kind: "contract-violation"; readonly reason: string };

/** An operation descriptor of a generated client (`endpoints.<id>`). */
export interface ComputeOperation<Req, Res> {
  readonly method: "GET" | "POST";
  readonly path: string;
  readonly request: z.ZodType<Req> | null;
  readonly response: z.ZodType<Res>;
  readonly errorStatuses: readonly number[];
  readonly error: z.ZodType<{ readonly error: { readonly code: string } }> | null;
}

export interface ComputeClientConfig {
  /** COMPUTE_URL of the bindings, e.g. "http://127.0.0.1:8001". Undefined when the app runs without Python. */
  readonly baseUrl: string | undefined;
  readonly fetch: typeof fetch;
  readonly timeoutMs?: number;
  readonly maxResponseBytes?: number;
}

const LOOPBACK_V4 = /^127(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

/** The base URL when it is http on a loopback address without credentials, query or fragment; otherwise null. */
export function parseComputeBaseUrl(raw: string | undefined): URL | null {
  if (raw === undefined || raw.trim() === "") return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" || url.username !== "" || url.password !== "" || url.search !== "" || url.hash !== "") return null;
  const host = url.hostname.toLowerCase();
  if (host !== "localhost" && host !== "[::1]" && !LOOPBACK_V4.test(host)) return null;
  if (!url.pathname.endsWith("/")) url.pathname = `${url.pathname}/`;
  return url;
}

const REJECTIONS: ReadonlySet<string> = new Set<ComputeRejection>(["validation_error", "computation_error", "payload_too_large"]);

function isTimeout(error: unknown, signal: AbortSignal): boolean {
  return signal.aborted || (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError"));
}

/** Reads at most `max` bytes of the body; null when it is longer. */
async function readCapped(response: Response, max: number): Promise<Uint8Array | null> {
  const declared = response.headers.get("content-length");
  if (declared !== null && Number(declared) > max) {
    await response.body?.cancel();
    return null;
  }
  if (response.body === null) return new Uint8Array();
  const reader = (response.body as ReadableStream<Uint8Array>).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = (await reader.read()) as { done: boolean; value?: Uint8Array };
    if (done || value === undefined) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function parseJson(bytes: Uint8Array): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes)) as unknown };
  } catch {
    return { ok: false };
  }
}

const violation = (reason: string): Result<never, ComputeFailure> => err({ kind: "contract-violation", reason });

/** Calls one operation of the compute service. Never throws for a failure of the service or the network. */
export async function callCompute<Req, Res>(
  config: ComputeClientConfig,
  operation: ComputeOperation<Req, Res>,
  body: Req,
): Promise<Result<Res, ComputeFailure>> {
  const base = parseComputeBaseUrl(config.baseUrl);
  if (base === null) return err({ kind: "not-configured" });
  if (operation.request !== null && !operation.request.safeParse(body).success) {
    return err({ kind: "rejected", code: "validation_error" });
  }
  const signal = AbortSignal.timeout(config.timeoutMs ?? DEFAULT_COMPUTE_TIMEOUT_MS);
  const url = new URL(operation.path.replace(/^\//, ""), base);
  let response: Response;
  try {
    response = await config.fetch(url, {
      method: operation.method,
      headers: operation.request === null ? { accept: "application/json" } : { accept: "application/json", "content-type": "application/json" },
      ...(operation.request === null ? {} : { body: JSON.stringify(body) }),
      redirect: "manual",
      signal,
    });
  } catch (error) {
    return err(isTimeout(error, signal) ? { kind: "timeout" } : { kind: "unreachable" });
  }
  let bytes: Uint8Array | null;
  try {
    bytes = await readCapped(response, config.maxResponseBytes ?? DEFAULT_COMPUTE_MAX_RESPONSE_BYTES);
  } catch (error) {
    return err(isTimeout(error, signal) ? { kind: "timeout" } : { kind: "unreachable" });
  }
  if (response.status >= 500) return err({ kind: "service-error", status: response.status });
  if (bytes === null) return violation("response too large");
  const isJson = (response.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase() === "application/json";
  if (response.status === 200) {
    if (!isJson) return violation("response is not JSON");
    const parsed = parseJson(bytes);
    if (!parsed.ok) return violation("response is not JSON");
    const result = operation.response.safeParse(parsed.value);
    return result.success ? ok(result.data) : violation("response does not match the schema");
  }
  if (operation.error !== null && operation.errorStatuses.includes(response.status) && isJson) {
    const parsed = parseJson(bytes);
    const result = parsed.ok ? operation.error.safeParse(parsed.value) : undefined;
    if (result?.success && REJECTIONS.has(result.data.error.code)) {
      return err({ kind: "rejected", code: result.data.error.code as ComputeRejection });
    }
  }
  return violation(`unexpected status ${response.status}`);
}
