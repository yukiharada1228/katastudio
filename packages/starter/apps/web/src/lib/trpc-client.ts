import { createTRPCClient, httpBatchLink, splitLink, type TRPCClient, type TRPCLink } from '@trpc/client'
import i18n from '../i18n/config'
import { ApiResponseError, fetchJsonResponse } from './json-fetch'

export const TRPC_UNAUTHORIZED_EVENT = 'kata:trpc-unauthorized'
/** Same-origin API base: the tRPC endpoint is `${API_BASE_URL}/trpc` (apps/api/src/app.ts serves /api/trpc). */
export const API_BASE_URL = '/api'
/**
 * Must equal TRPC_MAX_BATCH_SIZE of packages/platform/trpc/transport-limits.ts (the server rejects larger batches).
 * The web layer imports no server code at runtime (architecture/rules.json); test/web pins the two values together.
 */
export const TRPC_MAX_BATCH_SIZE = 10

/** Any tRPC router, as @trpc/client constrains it (the web layer imports no type from @trpc/server). */
type AnyRouter = ReturnType<typeof createTRPCClient> extends TRPCClient<infer TRouter> ? TRouter : never

interface AppTrpcClientOptions {
  baseUrl?: string
  fetchFn?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
  onUnauthorized?: () => void | Promise<void>
}

function createUnauthorizedHandler(onUnauthorized: AppTrpcClientOptions['onUnauthorized']) {
  // All failed procedures in one HTTP batch share the same Response.
  const handledResponses = new WeakMap<Response, Promise<void>>()
  return (response: Response | undefined): Promise<void> => {
    const pending = response && handledResponses.get(response)
    if (pending) return pending
    const notification = Promise.resolve().then(() => {
      if (onUnauthorized) return onUnauthorized()
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event(TRPC_UNAUTHORIZED_EVENT))
      }
    }).catch(() => {
      // A failed logout/redirect must not replace the original tRPC error.
    })
    if (response) handledResponses.set(response, notification)
    return notification
  }
}

/** One procedure of a mixed batch (HTTP 207) can still be UNAUTHORIZED; its status is in the body. */
async function hasUnauthorizedResult(response: Response): Promise<boolean> {
  if (response.status !== 207) return false
  try {
    const body: unknown = await response.clone().json()
    const results = Array.isArray(body) ? body : [body]
    return results.some((result: unknown) => {
      const data = (result as { error?: { data?: { code?: unknown; httpStatus?: unknown } } } | null)?.error?.data
      return data?.code === 'UNAUTHORIZED' || data?.httpStatus === 401
    })
  } catch {
    return false
  }
}

export function createAppTrpcClient<TRouter extends AnyRouter>(settings: AppTrpcClientOptions = {}) {
  const baseUrl = (settings.baseUrl ?? API_BASE_URL).replace(/\/+$/, '')
  // Resolved per request, so a test (or a later polyfill) that replaces the global fetch is used.
  const fetchFn = settings.fetchFn ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init))
  const notifyUnauthorized = createUnauthorizedHandler(settings.onUnauthorized)
  const transportOptions: Parameters<typeof httpBatchLink<AnyRouter>>[0] = {
    url: `${baseUrl}/trpc`,
    maxItems: TRPC_MAX_BATCH_SIZE,
    headers: () => ({ 'Accept-Language': i18n.language }),
    async fetch(url, requestInit) {
      let response: Response
      try {
        // tRPC types `signal` as `AbortSignal | undefined`; RequestInit (exactOptionalPropertyTypes) wants `AbortSignal | null`.
        response = await fetchJsonResponse(url, { ...requestInit, credentials: 'same-origin' } as RequestInit, fetchFn)
      } catch (error) {
        if (error instanceof ApiResponseError && error.status === 401) await notifyUnauthorized(undefined)
        throw error
      }
      // A proxy may return a 401 without a valid tRPC JSON body.
      if (response.status === 401 || await hasUnauthorizedResult(response)) await notifyUnauthorized(response)
      return response
    },
  };
  // The links do not depend on the procedures, so they are built for any router and serve the app's router.
  const links: TRPCLink<AnyRouter>[] = [
    splitLink({
      // Independent sections must not wait for the slowest procedure in a batch.
      condition: op => op.context.independentLoading === true,
      true: httpBatchLink({ ...transportOptions, maxItems: 1 }),
      false: httpBatchLink(transportOptions),
    }),
  ]
  return createTRPCClient<TRouter>({ links })
}
