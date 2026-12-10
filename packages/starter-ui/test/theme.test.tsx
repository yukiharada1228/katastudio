// @vitest-environment jsdom
// The theme contract (ADR-032 (4), ADR-043): Neutral is the default, project tokens override it, the root theme writes
// the mode on <html>, and the welcome panel renders from pre-built components.
import { act, cleanup, render, screen } from "@testing-library/react";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AppTheme } from "../src/app-theme";
import { tokens } from "../src/design-tokens";
import { appTheme, buildAppTheme } from "../src/theme";
import { WelcomePanel } from "../src/welcome-panel";

beforeAll(() => {
  // jsdom has no matchMedia; mode "system" reads prefers-color-scheme through it.
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }));
});
afterEach(cleanup);

describe("theme", () => {
  it("is Neutral as long as the project overrides nothing", () => {
    expect(tokens).toEqual({});
    expect(appTheme).toBe(neutralTheme);
  });

  it("extends Neutral with project tokens (one value or [light, dark])", () => {
    const theme = buildAppTheme({ "--color-accent": ["#0b57d0", "#a8c7fa"], "--radius-container": "4px" });
    expect(theme.name).toBe("app");
    expect(theme).not.toBe(neutralTheme);
    expect(JSON.stringify(theme)).toContain("light-dark(#0b57d0, #a8c7fa)");
  });

  it.each(["light", "dark"] as const)("writes data-theme=%s on <html> for the forced mode", (mode) => {
    render(
      <AppTheme mode={mode}>
        <p>content</p>
      </AppTheme>,
    );
    expect(document.documentElement.getAttribute("data-theme")).toBe(mode);
    expect(document.documentElement.getAttribute("data-astryx-theme")).toBe("neutral");
  });

  it("switches the mode at run time", () => {
    const view = render(<AppTheme mode="light">x</AppTheme>);
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    act(() => view.rerender(<AppTheme mode="dark">x</AppTheme>));
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
  });
});

describe("welcome panel", () => {
  it("renders the title as the page heading and the lead", () => {
    render(
      <AppTheme mode="light">
        <WelcomePanel title="Welcome" lead="Your app is running." />
      </AppTheme>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Welcome" })).toBeTruthy();
    expect(screen.getByText("Your app is running.").tagName).toBe("P");
    expect(screen.getByRole("region", { name: "Welcome" }).className).toContain("flex");
  });
});
