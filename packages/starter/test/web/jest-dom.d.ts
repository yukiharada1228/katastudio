// Types of the jest-dom matchers registered in ./setup.ts, declared on Vitest 5's `Matchers<R, T>` (the
// extension point Assertion and the asymmetric matchers share). See setup.ts for why the package's own
// "@testing-library/jest-dom/vitest" types are not used.
import type { TestingLibraryMatchers } from "@testing-library/jest-dom/matchers";

declare module "vitest" {
  // The type parameters must repeat Vitest's declaration exactly; T is unused by the jest-dom matchers.
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unused-vars
  interface Matchers<R extends void | Promise<void> = void | Promise<void>, T = unknown> extends TestingLibraryMatchers<unknown, R> {}
}
