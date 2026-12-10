// Workers entry of the generated API.
import { createApp } from "./app";
import type { Bindings } from "./bindings";

const app = createApp();

export default {
  fetch: (request, env, ctx) => app.fetch(request, env, ctx),
} satisfies ExportedHandler<Bindings>;
