// Runs once before the E2E suite (E38-06): every project's dev stack must answer /health. When Playwright started the
// stacks (`webServer`) they already do; with KATA_E2E_SERVERS=external a stack that is not running stops the suite
// here, before any browser starts, with a message that names the command to run, instead of failing each test on a
// connection error.
import type { FullConfig } from "playwright/test";

const PROBE_TIMEOUT_MS = 3_000;

async function answers(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
    return response.ok;
  } catch {
    return false;
  }
}

const HOW_TO_START: Record<string, string> = {
  starter: '"npm run dev" (port: KATA_WEB_PORT, default 5173)',
  "crud-fixture": '"node test/e2e/fixture-stack.ts" (port: KATA_E2E_FIXTURE_WEB_PORT, default 5274)',
};

export default async function globalSetup(config: FullConfig): Promise<void> {
  const missing: string[] = [];
  for (const project of config.projects) {
    const base = project.use.baseURL;
    if (base === undefined) continue;
    const health = new URL("/health", base).href;
    if (!(await answers(health))) {
      missing.push(`- ${project.name}: nothing answers ${health}. Start ${HOW_TO_START[project.name] ?? "its dev server"} and run the suite again.`);
    }
  }
  if (missing.length > 0) {
    throw new Error(`The E2E suite needs its dev servers, and these are not running:\n${missing.join("\n")}\nWithout KATA_E2E_SERVERS=external, "npm run test:e2e" starts them itself.`);
  }
}
