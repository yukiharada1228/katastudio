import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Environment for running npm in a throwaway project: no npm_config_* inherited from the npm process running
 * the tests (it would carry this repository's .npmrc settings, e.g. ignore-scripts), an empty user config,
 * a private cache, offline and no update check. Only the throwaway project's own .npmrc applies.
 */
export function isolatedNpmEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const home = mkdtempSync(join(tmpdir(), 'kata-npm-'));
  const userconfig = join(home, 'npmrc');
  writeFileSync(userconfig, '');
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!/^npm_/i.test(k)) env[k] = v;
  return {
    ...env,
    npm_config_userconfig: userconfig,
    npm_config_cache: join(home, 'cache'),
    npm_config_update_notifier: 'false',
    npm_config_fund: 'false',
    npm_config_audit: 'false',
    npm_config_offline: 'true',
    ...extra,
  };
}
