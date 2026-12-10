// Route table of the app (docs/framework/conventions.md C1): one array literal, string paths, statically imported
// components, so the Analyzer can read it without running the app.
import type { RouteObject } from "react-router";
import { HomePage } from "./pages/home";
import { NotFoundPage } from "./pages/not-found";

export const routes = [
  { path: "/", Component: HomePage },
  { path: "*", Component: NotFoundPage },
] as const satisfies RouteObject[];
