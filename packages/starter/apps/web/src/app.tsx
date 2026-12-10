// The app below the router: the shell with this app's route table. main.tsx adds the browser router.
import type { ReactNode } from "react";
import { AppShell } from "./lib/app-shell";
import { routes } from "./routes";

export function App(): ReactNode {
  return <AppShell routes={routes} />;
}
