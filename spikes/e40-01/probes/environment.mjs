// E40-01: environment facts, read-only. Runs `claude --version` only. Uses stat() on credential locations and
// never opens them. Does not query the Keychain. Writes results/environment-<platform>.json.
//
//   node probes/environment.mjs
import { spawnSync } from 'node:child_process';
import { statSync, lstatSync, realpathSync, accessSync, constants, writeFileSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { redact } from '../lib/canary.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const home = homedir();
const me = userInfo();

function info(path) {
  try {
    const l = lstatSync(path);
    const s = statSync(path);
    let writable = false;
    try { accessSync(path, constants.W_OK); writable = true; } catch { /* not writable */ }
    return {
      path: redact(path),
      exists: true,
      type: s.isDirectory() ? 'dir' : 'file',
      symlink: l.isSymbolicLink(),
      mode: (s.mode & 0o777).toString(8).padStart(4, '0'),
      ownedByCurrentUser: s.uid === me.uid,
      writableByCurrentUser: writable,
    };
  } catch (e) {
    return { path: redact(path), exists: false, error: e.code };
  }
}

const which = spawnSync('/usr/bin/which', ['claude'], { encoding: 'utf8' }).stdout.trim();
const version = which ? spawnSync(which, ['--version'], { encoding: 'utf8', timeout: 20000 }) : null;
let binary = null;
if (which) {
  const real = realpathSync(which);
  binary = { onPath: redact(which), resolved: redact(real), file: info(real), dir: info(dirname(real)) };
}

const managed = process.platform === 'darwin'
  ? '/Library/Application Support/ClaudeCode/managed-settings.json'
  : '/etc/claude-code/managed-settings.json';

const out = {
  spike: 'E40-01',
  generatedAt: new Date().toISOString(),
  platform: process.platform,
  osVersion: process.platform === 'darwin' ? spawnSync('sw_vers', ['-productVersion'], { encoding: 'utf8' }).stdout.trim() : null,
  arch: process.arch,
  node: process.version,
  claude: which ? { installed: true, versionOutput: version.stdout.trim(), exit: version.status } : { installed: false },
  claudeBinary: binary,
  credentialLocations: {
    note: 'stat only; contents not opened. macOS stores the login in the Keychain (not queried here); the file is the fallback store.',
    configDir: info(join(home, '.claude')),
    credentialsFile: info(join(home, '.claude', '.credentials.json')),
    claudeJson: info(join(home, '.claude.json')),
    projectsDir: info(join(home, '.claude', 'projects')),
    userSettings: info(join(home, '.claude', 'settings.json')),
    CLAUDE_CONFIG_DIR_set: process.env.CLAUDE_CONFIG_DIR !== undefined,
  },
  managedSettings: {
    file: info(managed),
    parentDir: info(dirname(managed)),
    grandparentDir: info(dirname(dirname(managed))),
  },
  sandboxExec: process.platform === 'darwin' ? info('/usr/bin/sandbox-exec') : null,
  // names only, never values: which credential-looking variables a process started from this shell would inherit
  inheritedEnvNames: {
    ANTHROPIC: Object.keys(process.env).filter((k) => k.startsWith('ANTHROPIC_')),
    CLAUDE: Object.keys(process.env).filter((k) => k.startsWith('CLAUDE')).sort(),
  },
};
const file = join(root, 'results', `environment-${process.platform}.json`);
writeFileSync(file, `${JSON.stringify(out, null, 2)}\n`);
console.log(`wrote ${redact(file)}`);
