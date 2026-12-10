// The root theme provider of the Studio screens (ADR-032 (4), ADR-043 (4)): the Neutral theme, one per document.
// It writes data-theme and data-astryx-theme on the Studio's own <html> only; the generated app shown in the
// preview frame is another document with its own root theme.
import type { ReactNode } from "react";
import { Theme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";

export type StudioColorMode = "system" | "light" | "dark";

export interface StudioThemeProps {
  readonly mode?: StudioColorMode;
  readonly children: ReactNode;
}

export function StudioTheme({ mode = "system", children }: StudioThemeProps): ReactNode {
  return (
    <Theme theme={neutralTheme} mode={mode}>
      {children}
    </Theme>
  );
}
