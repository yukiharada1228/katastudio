// Ports of the two dev stacks the E2E suite (E38-06) runs against, all on 127.0.0.1. The defaults differ from
// `npm run dev` (5173 / 8787), so a dev server the developer keeps open does not collide with the suite's own.
// With KATA_E2E_SERVERS=external the suite starts nothing and expects `npm run dev` on KATA_WEB_PORT (default 5173)
// and test/e2e/fixture-stack.ts on KATA_E2E_FIXTURE_WEB_PORT.
export const DEFAULT_PORTS = {
  /** `npm run dev` started by Playwright. */
  KATA_E2E_STARTER_WEB_PORT: 5273,
  KATA_E2E_STARTER_API_PORT: 8887,
  /** test/e2e/fixture-stack.ts. */
  KATA_E2E_FIXTURE_WEB_PORT: 5274,
  KATA_E2E_FIXTURE_API_PORT: 8888,
  /** `npm run dev` started by hand (external mode): its own default. */
  KATA_WEB_PORT: 5173,
} as const;

export type PortVariable = keyof typeof DEFAULT_PORTS;

/** The port in `variable`, or its default; anything but a whole number from 1 to 65535 is an error. */
export function e2ePort(env: NodeJS.ProcessEnv, variable: PortVariable): number {
  const raw = env[variable];
  if (raw === undefined || raw === "") return DEFAULT_PORTS[variable];
  if (!/^\d{1,5}$/.test(raw) || Number(raw) < 1 || Number(raw) > 65535) {
    throw new Error(`${variable} must be a port number from 1 to 65535 (found "${raw}").`);
  }
  return Number(raw);
}
