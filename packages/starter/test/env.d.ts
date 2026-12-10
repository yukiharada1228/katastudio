import type { Bindings } from "../apps/api/src/bindings";

declare global {
  namespace Cloudflare {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type -- merges the app bindings into `env`
    interface Env extends Bindings {}
    interface GlobalProps {
      mainModule: typeof import("../apps/api/src/index");
    }
  }
}

export {};
