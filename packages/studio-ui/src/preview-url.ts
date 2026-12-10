// Which address the preview frame may show (ADR-043 (4), ADR-050, threat model T-28): the generated app's local dev
// server, on a loopback host over http(s), on another origin than the Studio. A same-origin page would share the
// Studio's document context (storage, cookies, scripts reaching the parent), so it is refused, as is any other host.

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

export type PreviewUrlResult = { readonly ok: true; readonly url: string } | { readonly ok: false; readonly reason: string };

export function checkPreviewUrl(src: string, studioOrigin: string): PreviewUrlResult {
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return { ok: false, reason: "not an absolute URL" };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return { ok: false, reason: `scheme ${url.protocol} is not allowed` };
  if (!LOOPBACK.has(url.hostname)) return { ok: false, reason: `host ${url.hostname} is not a loopback address` };
  if (url.username || url.password) return { ok: false, reason: "credentials in the URL are not allowed" };
  if (url.origin === studioOrigin) return { ok: false, reason: "the preview must be on another origin than the Studio" };
  return { ok: true, url: url.href };
}
