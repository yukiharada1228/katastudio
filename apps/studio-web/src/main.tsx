// Entry of the Studio screens. The Studio local server (E19-01) serves this page; the API is on the same origin.
// Order: take the launch token out of the address before anything else runs, exchange it for a session, then render.
import "@katastudio/studio-ui/studio.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter } from "react-router";
import { createApiClient } from "./api/client";
import { bootstrapSession, createSessionStore } from "./api/session";
import { StudioApp, createQueryClient } from "./app/app";
import { routes } from "./app/routes";

function sessionStorageOrNull(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

async function start(container: HTMLElement): Promise<void> {
  const baseUrl = window.location.origin;
  const session = createSessionStore(sessionStorageOrNull());
  await bootstrapSession({ baseUrl, location: window.location, history: window.history, store: session });

  const api = createApiClient({ baseUrl, session: () => session.get(), onUnauthorized: () => session.clear() });
  const queryClient = createQueryClient();
  const router = createBrowserRouter(routes);

  createRoot(container).render(
    <StrictMode>
      <StudioApp api={api} session={session} queryClient={queryClient} router={router} />
    </StrictMode>,
  );
}

const container = document.getElementById("root");
if (container === null) throw new Error("index.html has no #root element.");
void start(container);
