// The root theme provider of the app (ADR-032 (4), ADR-043 (4)): one per document, around everything the app
// renders. It writes data-theme ("light" | "dark") and data-astryx-theme on <html>. The mode follows the OS by
// default ("system"); "light" and "dark" force one.
//
// Source: packages/starter-ui of KataStudio (MIT), copied into the generated app as apps/web/src/ui/app-theme.tsx.
import type { ReactNode } from "react";
import { Theme } from "@astryxdesign/core/theme";
import { appTheme } from "./theme";

export type ColorMode = "system" | "light" | "dark";

export interface AppThemeProps {
  readonly mode?: ColorMode;
  readonly children: ReactNode;
}

export function AppTheme({ mode = "system", children }: AppThemeProps): ReactNode {
  return (
    <Theme theme={appTheme} mode={mode}>
      {children}
    </Theme>
  );
}
