// Setup of the web tests (jsdom): a fresh query cache, English messages and an online browser for every test;
// rendered trees, stubbed globals (fetch) and listeners are removed afterwards.
import { onlineManager } from "@tanstack/react-query";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import i18n from "../../apps/web/src/i18n/config";
import { appQueryClient, replaceAppQueryClient } from "../../apps/web/src/lib/query-client";

beforeEach(async () => {
  replaceAppQueryClient();
  onlineManager.setOnline(true);
  await i18n.changeLanguage("en");
});

afterEach(() => {
  cleanup();
  appQueryClient.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
