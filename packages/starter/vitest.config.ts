import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      remoteBindings: false,
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        // The API never calls out; any outbound request in a test is a failure.
        outboundService: (request: Request) => new Response(`Unexpected outbound request: ${new URL(request.url).origin}`, { status: 599 }),
      },
    }),
  ],
  test: {
    include: ["test/**/*.test.ts"],
    // The tests run inside workerd, which has no access to a module cache on the host disk.
    fsModuleCache: false,
  },
});
