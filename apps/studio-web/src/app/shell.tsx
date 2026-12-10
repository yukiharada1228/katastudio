// The frame of every Studio screen: the header and the main area. Without a session it shows how to reopen Studio
// instead of the routed screen, so no screen (and no API call) runs without one.
import type { ReactNode } from "react";
import { Link, Outlet } from "react-router";
import { useHasSession } from "../api/context";
import { SessionRequired } from "./session-required";

export function Shell({ children }: { children?: ReactNode }): ReactNode {
  const hasSession = useHasSession();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center gap-4 border-b border-current/10 px-6 py-3">
        <Link to="/" className="font-semibold no-underline">
          KataStudio
        </Link>
      </header>
      <main className="flex-1 px-6 py-8">{hasSession ? (children ?? <Outlet />) : <SessionRequired />}</main>
    </div>
  );
}
