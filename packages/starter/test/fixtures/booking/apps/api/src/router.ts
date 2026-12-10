// Router of the booking fixture app (the shape of apps/api/src/router.ts with one more module).
import { bookingRouter, type BookingDeps } from "../../../packages/modules/booking";
import { t } from "../../../packages/platform/trpc/init";

export interface AppDeps {
  readonly booking: BookingDeps;
}

export function createAppRouter(deps: AppDeps) {
  return t.router({
    booking: bookingRouter(deps.booking),
  });
}

export type AppRouter = ReturnType<typeof createAppRouter>;
