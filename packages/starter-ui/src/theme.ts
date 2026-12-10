// The app's theme (ADR-032 (4)): the Neutral theme, or the Neutral theme with the overrides of design-tokens.ts.
// The pre-built Neutral theme comes with its CSS (theme.css, imported by app.css); overrides are added by the
// theme provider at run time. Nothing else in the app reads token values.
//
// Source: packages/starter-ui of KataStudio (MIT), copied into the generated app as apps/web/src/ui/theme.ts.
import { defineTheme, type DefinedTheme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";
import { themeName, tokens, type ThemeTokens } from "./design-tokens";

/** The theme for the given overrides: Neutral itself when there is none. */
export function buildAppTheme(overrides: ThemeTokens, name: string = themeName): DefinedTheme {
  const entries = Object.entries(overrides);
  if (entries.length === 0) return neutralTheme;
  return defineTheme({ name, extends: neutralTheme, tokens: Object.fromEntries(entries) });
}

/** The app's theme. */
export const appTheme: DefinedTheme = buildAppTheme(tokens);
