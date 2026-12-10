// Baseline path rules of the engine (docs/spikes/E32-12.md §3.1 `validateTarget`, syntactic part). The CLI passes
// the stricter ADR-023 rule (`projectTargetProblem` of @katastudio/cli/contracts: secret files, .claude, package
// manifests, hook configuration, ...) as `targetProblem`; the engine applies this baseline on its own as well, so a
// caller that forgets the policy still cannot make the engine plan a write outside the project or into Git or the
// engine's own state. Comparisons that decide a location are case- and Unicode-normalization-insensitive, because the
// default macOS volume (APFS) and Windows are (E32-12 §3.1: `.STUDIO/txn` and `.DEV.VARS` passed a case-sensitive
// check).

/** Case- and Unicode-normalization-insensitive key of a path or segment. */
export const foldPath = (s: string): string => s.normalize('NFC').toLowerCase();

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$)(\..*)?$/i;

/** Syntactic problem of a project-relative POSIX path, or null. */
export function pathProblem(p: string): string | null {
  if (p.length === 0) return 'empty';
  if (p.length > 1024) return 'too-long';
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(p)) return 'control-character';
  if (p.includes('\\')) return 'backslash';
  if (p.startsWith('/')) return 'absolute';
  if (p.includes(':')) return 'colon';
  if (p.normalize('NFC') !== p) return 'not-nfc';
  for (const s of p.split('/')) {
    if (s === '..') return 'traversal';
    if (s === '' || s === '.') return 'empty-or-dot-segment';
    if (WINDOWS_RESERVED.test(s)) return 'reserved-name';
    if (/[. ]$/.test(s)) return 'trailing-dot-or-space';
  }
  return null;
}

/** Directories the engine never plans a write into, at any depth: Git internals and the engine's own state. */
const ENGINE_FORBIDDEN = new Set(['.git', '.studio']);

/** Baseline problem of a path the plan writes: syntax, then Git and engine state at any depth. */
export function baselineTargetProblem(p: string): string | null {
  const syntactic = pathProblem(p);
  if (syntactic) return syntactic;
  return p.split('/').some((s) => ENGINE_FORBIDDEN.has(foldPath(s))) ? 'forbidden-location' : null;
}
