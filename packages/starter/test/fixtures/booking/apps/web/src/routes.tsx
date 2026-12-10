// Route table of the booking fixture app (docs/framework/conventions.md C1).
import type { RouteObject } from "react-router";
import { BookingDetailPage } from "./pages/booking-detail";
import { BookingsPage } from "./pages/bookings";
import { NotFoundPage } from "./pages/not-found";
import { SignInPage } from "./pages/sign-in";

export const routes = [
  { path: "/bookings", Component: BookingsPage },
  { path: "/bookings/:id", Component: BookingDetailPage },
  { path: "/sign-in", Component: SignInPage },
  { path: "*", Component: NotFoundPage },
] as const satisfies RouteObject[];
