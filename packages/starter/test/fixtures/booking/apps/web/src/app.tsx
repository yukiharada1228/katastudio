// The booking fixture app below the router (the shape of the starter's apps/web/src/app.tsx with a sign-in path).
import type { ReactNode } from "react";
import "./i18n/messages";
import { AppShell } from "./lib/app-shell";
import { routes } from "./routes";

export interface BookingAppProps {
  /** Id of the signed-in user (the auth module provides it). */
  readonly userId?: string | null;
}

export function BookingApp({ userId = null }: BookingAppProps): ReactNode {
  return <AppShell routes={routes} userId={userId} signInPath="/sign-in" />;
}
