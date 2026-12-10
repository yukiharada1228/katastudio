// MSW handlers for the management API. Use them in Studio UI tests (msw/node) and in the browser during development
// (msw/browser) before the real server (E04-03) exists:
//
//   const server = setupServer(...createHandlers({ scenario: 'starting' }));
//
// msw is an optional peer dependency: only code that imports '@katastudio/control-contracts/mocks' needs it.
import { http, type HttpHandler } from 'msw/http';
import { API_BASE_PATH } from '../src/wire.ts';
import { MockBackend, type MockBackendOptions } from './backend.ts';

export interface HandlerOptions extends MockBackendOptions {
  /** Origin of the Studio server, e.g. http://127.0.0.1:4310. Defaults to any origin. */
  readonly origin?: string;
  /** Pass a backend to inspect or share its state; a new one is created from the options otherwise. */
  readonly backend?: MockBackend;
}

export function createHandlers(opts: HandlerOptions = {}): HttpHandler[] {
  const backend = opts.backend ?? new MockBackend(opts);
  const origin = opts.origin ?? '*';
  return [http.all(`${origin}${API_BASE_PATH}/:procedure`, ({ request }) => backend.handle(request))];
}
