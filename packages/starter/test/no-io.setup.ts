// Setup of the "unit" project: domain and use-case tests run without a database or the network. There is no D1
// binding in this project, and any fetch or WebSocket attempt fails the test.
import { beforeEach } from "vitest";

const refuse = (what: string) => () => {
  throw new Error(`${what} is not available in unit tests (domain and use-cases run without I/O).`);
};

beforeEach(() => {
  globalThis.fetch = refuse("fetch");
  globalThis.WebSocket = refuse("WebSocket") as unknown as typeof WebSocket;
});
