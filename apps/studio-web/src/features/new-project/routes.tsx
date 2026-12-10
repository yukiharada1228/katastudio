import type { RouteObject } from "react-router";
import { NewProjectPage } from "./new-project-page";

export const routes: RouteObject[] = [{ path: "projects/new", element: <NewProjectPage /> }];
