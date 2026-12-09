import { execFileSync } from 'node:child_process';

/** Files tracked by git (plus untracked, not ignored files), repository-relative. */
export function trackedFiles(root: string): string[] {
  const out = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' });
  return [...new Set(out.split('\0').filter(Boolean))].sort();
}
