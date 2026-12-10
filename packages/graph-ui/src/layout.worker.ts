// The layout Web Worker: runs computeLayout off the main thread. Messages come only from layout-engine.ts in the
// same origin; a malformed request is answered with an error, never evaluated.
import { handleLayoutMessage } from "./layout-protocol";

interface WorkerScope {
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
  postMessage(message: unknown): void;
}

const scope = globalThis as unknown as WorkerScope;
scope.onmessage = (event) => {
  scope.postMessage(handleLayoutMessage(event.data));
};
