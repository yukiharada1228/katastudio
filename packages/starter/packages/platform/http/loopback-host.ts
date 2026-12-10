// Host header check of the generated API (threat model T-28, E09-04). The app runs on the user's own PC and binds
// loopback only (ADR-050), so a request whose Host names anything other than this machine comes from a page that
// resolved its own domain to 127.0.0.1 (DNS rebinding). Accepted, as Vite's dev server accepts them
// (`server.allowedHosts: []`): "localhost", "*.localhost" and IP address literals, with any port. A hosted deploy
// (deferred, ADR-050) has to replace this check with its own host list.
import type { MiddlewareHandler } from "hono";
import { errorBody } from "./errors";

const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
const IPV6 = /^\[[0-9a-f:.]+\]$/i;

/** The host name of a Host header value without its port ("[::1]" keeps its brackets), or null when malformed. */
function hostName(host: string): string | null {
  const match = /^(\[[^\]]*\]|[^:[\]]+)(?::\d{1,5})?$/.exec(host.trim());
  return match?.[1]?.toLowerCase() ?? null;
}

/** Whether a Host header value names this machine. */
export function isLoopbackHost(host: string | undefined): boolean {
  if (host === undefined) return false;
  const name = hostName(host)?.replace(/\.$/, "");
  if (name === undefined || name === "") return false;
  return name === "localhost" || name.endsWith(".localhost") || IPV4.test(name) || IPV6.test(name);
}

/** Refuses (403) every request whose Host header does not name this machine. */
export function loopbackHostOnly(): MiddlewareHandler {
  return async (c, next) => {
    if (!isLoopbackHost(c.req.header("host") ?? new URL(c.req.url).host)) {
      return c.json(errorBody("FORBIDDEN_HOST", "This server only answers requests addressed to localhost."), 403);
    }
    await next();
  };
}
