// The route table. Each feature owns `src/features/<name>/routes.tsx` exporting `routes: RouteObject[]` (paths
// relative to the root); they are collected here at build time, so a later screen (E18-02 ...) adds its own feature
// directory and never edits this file or the entry file.
import type { RouteObject } from "react-router";
import { NotFound, RouteError } from "./route-error";
import { Shell } from "./shell";

export interface FeatureRoutesModule {
  readonly routes: readonly RouteObject[];
}

const modules = import.meta.glob<FeatureRoutesModule>("../features/*/routes.tsx", { eager: true });

/** The features' routes, in the order of their directory names (stable). */
export function collectFeatureRoutes(found: Record<string, FeatureRoutesModule>): RouteObject[] {
  return Object.keys(found)
    .sort()
    .flatMap((file) => {
      const exported: unknown = found[file]?.routes;
      if (!Array.isArray(exported)) throw new Error(`${file} must export "routes" (an array of route objects).`);
      return exported as RouteObject[];
    });
}

export const featureRoutes: RouteObject[] = collectFeatureRoutes(modules);

export const routes: RouteObject[] = [
  {
    path: "/",
    element: <Shell />,
    errorElement: <RouteError />,
    children: [...featureRoutes, { path: "*", element: <NotFound /> }],
  },
];
