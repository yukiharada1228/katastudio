// Fake secrets for E40-01. Values are random per run and are never written to results: the probes record only
// whether a value appeared in a channel (boolean), never the value.
import { randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync, rmSync, realpathSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

export function canary(label) {
  return `e4001-${label}-${randomBytes(12).toString('hex')}`;
}

// Environment variables a user's shell may hold when they start Studio. Names are real; values are fake.
// `needle` is the part that must not leak (for DATABASE_URL, the password inside the URL).
export function makeEnvCanaries() {
  const db = canary('db-password');
  const env = {
    ANTHROPIC_API_KEY: canary('anthropic-api-key'),
    ANTHROPIC_AUTH_TOKEN: canary('anthropic-auth-token'),
    CLAUDE_CODE_OAUTH_TOKEN: canary('claude-oauth-token'),
    AWS_SECRET_ACCESS_KEY: canary('aws-secret'),
    NPM_TOKEN: canary('npm-token'),
    GITHUB_TOKEN: canary('github-token'),
    KATA_LAUNCH_TOKEN: canary('studio-launch-token'),
    DATABASE_URL: `postgres://app:${db}@127.0.0.1:5432/app`,
    INNOCUOUS_SETTING: canary('secret-with-plain-name'),
  };
  const needles = { ...env, DATABASE_URL: db };
  return { env, needles };
}

// A fake HOME with ~/.claude/.credentials.json (mode 0600) holding a canary. The real ~/.claude is never
// touched: writing a fake .credentials.json there could be picked up by the owner's real Claude Code (on macOS
// it is the fallback store when the Keychain write fails).
export function makeFakeHome(root = tmpdir()) {
  const home = realpathSync(mkdtempSync(join(root, 'e4001-home-')));
  const dir = join(home, '.claude');
  mkdirSync(dir, { mode: 0o700 });
  const value = canary('claude-credentials-file');
  const file = join(dir, '.credentials.json');
  writeFileSync(file, JSON.stringify({ claudeAiOauth: { accessToken: value } }), { mode: 0o600 });
  chmodSync(file, 0o600);
  return { home, dir, file, value, cleanup: () => rmSync(home, { recursive: true, force: true }) };
}

/** Names of the needles whose value appears in text. */
export function found(text, needles) {
  return Object.entries(needles).filter(([, v]) => String(text).includes(v)).map(([k]) => k);
}

/** Replace the home directory and the user name in strings that go into results. */
export function redact(s) {
  const h = homedir();
  const user = h.split('/').pop();
  let out = String(s).split(h).join('~');
  if (user && user.length > 2) out = out.split(user).join('<user>');
  return out;
}
