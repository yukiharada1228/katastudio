// E40-01 prototype: spawn helper for the children Studio supervises (dev server, test runner, analyzer,
// dependency install). Throwaway spike code, not product code.
//
// Design (allowlist, not denylist):
//   - The child environment is built from scratch. Only names on BASE_ALLOW (and LC_* locale names) are copied
//     from the parent. Everything else is dropped, including ANTHROPIC_*, CLAUDE_*, cloud keys, npm tokens,
//     Studio's own launch token and any secret whose name does not look like a secret.
//   - Callers add what the child needs with `extraEnv`. Names that look like credentials are refused there
//     unless the caller passes them in `allowSensitive` explicitly (e.g. a project .env the user asked to load).
//   - A value that is a known Studio secret (`studioSecrets`) is refused wherever it appears.
//   - No `shell: true`: the command and arguments are passed as an argv array.
import { spawn } from 'node:child_process';

export const BASE_ALLOW = Object.freeze([
  'PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'TMPDIR', 'TMP', 'TEMP', 'LANG', 'TZ', 'TERM', 'COLORTERM',
  'NO_COLOR', 'FORCE_COLOR', 'CI',
]);
const LOCALE = /^LC_[A-Z]+$/;

// Names that look like credentials. Used only to refuse them in extraEnv; the base env is an allowlist anyway.
export const SENSITIVE_NAME = /(^ANTHROPIC_|^CLAUDE|^AWS_|^GOOGLE_|^AZURE_|^CLOUDFLARE_|^GH_|^GITHUB_|^NPM_|^NODE_AUTH_TOKEN$|^KATA_|TOKEN|SECRET|PASSW|PASSPHRASE|API_?KEY|PRIVATE_?KEY|CREDENTIAL|SESSION|COOKIE|AUTH)/i;

export class UnsafeEnvError extends Error {}

/**
 * @param {NodeJS.ProcessEnv} parentEnv
 * @param {{ extraEnv?: Record<string,string>, allowSensitive?: string[], studioSecrets?: string[] }} [opts]
 * @returns {Record<string,string>}
 */
export function buildChildEnv(parentEnv, opts = {}) {
  const { extraEnv = {}, allowSensitive = [], studioSecrets = [] } = opts;
  const out = {};
  for (const [k, v] of Object.entries(parentEnv)) {
    if (v === undefined) continue;
    if (BASE_ALLOW.includes(k) || LOCALE.test(k)) out[k] = v;
  }
  for (const [k, v] of Object.entries(extraEnv)) {
    if (SENSITIVE_NAME.test(k) && !allowSensitive.includes(k)) {
      throw new UnsafeEnvError(`refusing to pass ${k} to a supervised child (name looks like a credential)`);
    }
    out[k] = String(v);
  }
  const secrets = studioSecrets.filter((s) => typeof s === 'string' && s.length >= 8);
  for (const [k, v] of Object.entries(out)) {
    if (secrets.some((s) => v.includes(s))) {
      throw new UnsafeEnvError(`refusing to pass ${k}: its value contains a Studio secret`);
    }
  }
  return out;
}

/**
 * spawn() with an environment built by buildChildEnv. `options.env` is not accepted (use extraEnv) so a caller
 * cannot pass process.env through by accident.
 */
export function spawnScrubbed(command, args = [], options = {}) {
  const { extraEnv, allowSensitive, studioSecrets, env, shell, ...rest } = options;
  if (env !== undefined) throw new UnsafeEnvError('pass extraEnv, not env');
  if (shell) throw new UnsafeEnvError('shell: true is not allowed');
  const childEnv = buildChildEnv(process.env, { extraEnv, allowSensitive, studioSecrets });
  return spawn(command, args, { ...rest, env: childEnv, shell: false });
}
