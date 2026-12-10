// Setup of the vitest project "web" (jsdom): jest-dom matchers on this project's `expect`, and a clean DOM
// after each test. App-specific providers and mocks (tRPC, TanStack Query, router, i18n) belong to the web app
// (E38-02) and its MSW handlers (E38-06), not here.
import * as matchers from "@testing-library/jest-dom/matchers";
import { cleanup } from "@testing-library/react";
import { afterEach, expect } from "vitest";

// Registered here instead of importing "@testing-library/jest-dom/vitest": the type augmentation shipped there
// (`Assertion<T = any>`) conflicts with Vitest 5's `Assertion<R, T>` under skipLibCheck false (TS2428).
// The matcher types come from ./jest-dom.d.ts.
expect.extend(matchers);

afterEach(() => {
  cleanup();
});
