// Checks that run before a script starts a long-lived process (E09-04): the Node.js version and free ports. Each
// returns a message for a person (or Claude Code) to act on, or null; the caller prints it and exits with code 1.
import { createServer } from "node:net";

/**
 * `engines.node` of the starter is `>=<min> <<max>` (e.g. `>=26.0.0 <27`). Returns why `version` (as in
 * `process.versions.node`) does not satisfy it, or null.
 */
export function nodeVersionProblem(version: string, engines: string): string | null {
  const range = /^>=(\d+)\.(\d+)\.(\d+) <(\d+)$/.exec(engines.trim());
  if (range === null) return `package.json "engines.node" must have the form ">=X.Y.Z <M" (found "${engines}").`;
  const actual = /^v?(\d+)\.(\d+)\.(\d+)/.exec(version);
  if (actual === null) return `Cannot read the Node.js version "${version}".`;
  const [a, b, c] = [Number(actual[1]), Number(actual[2]), Number(actual[3])];
  const [ma, mb, mc, below] = [Number(range[1]), Number(range[2]), Number(range[3]), Number(range[4])];
  const atLeast = a !== ma ? a > ma : b !== mb ? b > mb : c >= mc;
  if (atLeast && a < below) return null;
  return `This app needs Node.js ${engines} (package.json "engines.node"), but this is Node.js ${version}. Install Node.js ${ma} and run the command again.`;
}

/** Reads a port from the environment: a whole number from 1 to 65535, or `fallback` when the variable is unset or empty. */
export function portFromEnv(env: NodeJS.ProcessEnv, name: string, fallback: number): number | string {
  const raw = env[name];
  if (raw === undefined || raw === "") return fallback;
  if (!/^\d{1,5}$/.test(raw) || Number(raw) < 1 || Number(raw) > 65535) return `${name} must be a port number from 1 to 65535 (found "${raw}").`;
  return Number(raw);
}

export type PortState = "free" | "in-use" | "unavailable";

/** Whether `port` can be bound on `host` right now. "unavailable": the address does not exist here (e.g. no IPv6). */
export function probePort(host: string, port: number): Promise<PortState> {
  return new Promise((resolve) => {
    const server = createServer();
    server.once("error", (error: NodeJS.ErrnoException) => {
      resolve(error.code === "EADDRINUSE" || error.code === "EACCES" ? "in-use" : "unavailable");
    });
    server.listen({ host, port, exclusive: true }, () => {
      server.close(() => resolve("free"));
    });
  });
}

export function portInUseMessage(host: string, port: number, variable: string): string {
  const where = host.includes(":") ? `[${host}]:${port}` : `${host}:${port}`;
  return `Port ${port} is already in use (${where}). Stop the program that uses it, or set ${variable} to a free port, and run the command again.`;
}
