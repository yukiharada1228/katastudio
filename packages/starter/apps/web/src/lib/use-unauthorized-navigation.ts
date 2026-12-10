// Moves to the sign-in screen when the API answers 401 (TRPC_UNAUTHORIZED_EVENT from trpc-client.ts). The page the
// user was on travels in the history state, not in the URL, so it does not reach logs or the Referer header.
import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router";
import { TRPC_UNAUTHORIZED_EVENT } from "./trpc-client";

export interface UnauthorizedNavigationState {
  /** Path (with search) the user was on when the API answered 401. */
  readonly from: string;
}

/** With `signInPath` undefined (the starter has no auth module yet) the hook does nothing. */
export function useUnauthorizedNavigation(signInPath: string | undefined): void {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();

  useEffect(() => {
    if (signInPath === undefined) return;
    const onUnauthorized = () => {
      if (pathname === signInPath) return;
      const state: UnauthorizedNavigationState = { from: `${pathname}${search}` };
      void navigate(signInPath, { replace: true, state });
    };
    window.addEventListener(TRPC_UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(TRPC_UNAUTHORIZED_EVENT, onUnauthorized);
  }, [navigate, pathname, search, signInPath]);
}
