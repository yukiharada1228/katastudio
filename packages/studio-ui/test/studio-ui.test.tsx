// @vitest-environment jsdom
// studio-ui (ADR-043): the Studio's root theme, the preview frame of the generated app (another loopback origin, a
// separate document: the Studio's theme and CSS do not reach it) and the Studio CSS entry.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { checkCssEntry } from "@katastudio/starter-ui/check-css-layers";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { PreviewFrame, StudioTheme, checkPreviewUrl } from "../src/index";

const PKG = join(import.meta.dirname, "..");
const STUDIO = "http://127.0.0.1:4310";

beforeAll(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }));
});
afterEach(cleanup);

describe("preview address", () => {
  it.each(["http://127.0.0.1:5173/", "http://localhost:5173/bookings?x=1", "http://[::1]:5173/", "https://127.0.0.1:8443/"])("allows the local app at %s", (src) => {
    expect(checkPreviewUrl(src, STUDIO).ok).toBe(true);
  });

  it.each([
    ["http://127.0.0.1:4310/app", "another origin than the Studio"],
    ["https://example.com/", "not a loopback address"],
    ["http://192.168.1.10:5173/", "not a loopback address"],
    ["javascript:alert(1)", "scheme javascript: is not allowed"],
    ["file:///etc/hosts", "scheme file: is not allowed"],
    ["http://user:pw@127.0.0.1:5173/", "credentials in the URL"],
    ["/relative", "not an absolute URL"],
  ])("refuses %s (%s)", (src, reason) => {
    const r = checkPreviewUrl(src, STUDIO);
    expect(r.ok).toBe(false);
    expect(r.ok ? "" : r.reason).toContain(reason);
  });
});

describe("Studio theme and preview frame", () => {
  it("the Studio theme writes its mode on the Studio's <html> only; the preview frame stays a separate, untouched document", () => {
    render(
      <StudioTheme mode="dark">
        <PreviewFrame src="http://127.0.0.1:5173/" title="Preview" studioOrigin={STUDIO} />
      </StudioTheme>,
    );
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    const frame = screen.getByTitle<HTMLIFrameElement>("Preview");
    expect(frame.getAttribute("src")).toBe("http://127.0.0.1:5173/");
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts allow-same-origin allow-forms");
    expect(frame.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(frame.getAttribute("srcdoc")).toBeNull();
    expect(frame.getAttribute("style")).toBeNull();
    // jsdom does not load the app; its frame document must still carry nothing of the Studio's theme
    const inner = frame.contentDocument?.documentElement;
    expect(inner?.getAttribute("data-theme") ?? null).toBeNull();
    expect(inner?.getAttribute("data-astryx-theme") ?? null).toBeNull();
    expect(frame.contentDocument?.querySelectorAll("style, link").length ?? 0).toBe(0);
  });

  it("shows why a preview address is refused instead of loading it", () => {
    render(<PreviewFrame src="https://example.com/" title="Preview" studioOrigin={STUDIO} />);
    expect(screen.queryByTitle("Preview")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("not a loopback address");
  });
});

describe("Studio CSS entry", () => {
  it("has the contract form, the same as the generated app's", () => {
    const studio = readFileSync(join(PKG, "src/studio.css"), "utf8");
    expect(checkCssEntry(studio)).toEqual([]);
    const statements = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "").trim();
    expect(statements(studio)).toBe(statements(readFileSync(join(PKG, "../starter-ui/src/app.css"), "utf8")));
  });
});
