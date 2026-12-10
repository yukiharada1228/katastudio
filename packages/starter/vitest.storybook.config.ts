// Stories as browser tests (E38-03): @storybook/addon-vitest turns each story into a test, run headless in
// Chromium through @vitest/browser-playwright. `npm run test:storybook` (needs `npx playwright install chromium`
// once). Kept out of vitest.config.ts so that `npm test` needs no browser.
import { fileURLToPath } from "node:url";
import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import { playwright } from "@vitest/browser-playwright";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";
import preview from "./.storybook/vite.config.ts";

// The test guard Storybook 10.6.9 generates in each story file checks that Vitest runs this file by comparing
// `convertToFilePath(import.meta.url)` with Vitest's file path; convertToFilePath decodes "%20" and nothing else.
// Under a path with other non-ASCII characters (a Japanese user or folder name, common on a local install) every
// story file then fails with "No test suite found" (measured, docs/framework/extraction-map.md, E38-03).
// Decoding the whole URL before the comparison fixes it.
const GUARD = "convertToFilePath(import.meta.url)";
const STORY_FILE = /\.stories\.[jt]sx?$/;
const decodeStoryFileUrl: Plugin = {
  name: "kata-storybook-decode-story-file-url",
  enforce: "post",
  transform(code, id) {
    const [file = ""] = id.split("?");
    if (!STORY_FILE.test(file) || !code.includes(GUARD)) return null;
    return code.split(GUARD).join("convertToFilePath(decodeURI(import.meta.url))");
  },
};

export default defineConfig({
  ...preview,
  plugins: [...preview.plugins, storybookTest({ configDir: fileURLToPath(new URL("./.storybook", import.meta.url)) }), decodeStoryFileUrl],
  test: {
    name: "storybook",
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: "chromium" }],
    },
  },
});
