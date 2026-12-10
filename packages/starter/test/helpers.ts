// Shared helpers for the workerd tests (they run inside workerd through @cloudflare/vitest-plugin).

export interface TrpcErrorBody {
  error: {
    message: string;
    code: number;
    data: {
      code: string;
      httpStatus: number;
      path?: string;
      stack?: unknown;
      applicationCode?: string;
      details?: unknown;
    };
  };
}

export const BASE = "http://localhost";

/** URL of a tRPC query (GET) with its JSON input, as @trpc/client's httpLink sends it. */
export function queryUrl(procedure: string, input?: unknown): string {
  const search = input === undefined ? "" : `?input=${encodeURIComponent(JSON.stringify(input))}`;
  return `${BASE}/api/trpc/${procedure}${search}`;
}

export function mutationRequest(procedure: string, input: unknown): Request {
  return new Request(`${BASE}/api/trpc/${procedure}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function json<T>(response: Response): Promise<T> {
  return response.json<T>();
}
