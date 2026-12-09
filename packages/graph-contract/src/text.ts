// String rules shared by the schemas: project-relative paths and text that is safe to show in the Studio.
// Graph text is data, never markup or code: labels and attributes may not contain `<`/`>` or executable URL schemes,
// and attributes are typed fields (no free-form "code"/"html" field exists), so a graph cannot carry HTML or scripts.
import { z } from 'zod';
import type { IssueCode } from './issues.ts';

export interface TextProblem {
  code: IssueCode;
  message: string;
}

// C0 controls, DEL and C1 controls.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
// Same, but tab and line feed are allowed (diagnostic messages may span lines).
// eslint-disable-next-line no-control-regex
const CONTROL_EXCEPT_TAB_LF = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/;
const EXECUTABLE_URL = /^\s*(?:javascript|vbscript|data)\s*:/i;

export const MAX_PATH_LENGTH = 1024;

/**
 * Checks a project-relative path. Accepted: POSIX separators, no leading `/`, no `..`/`.`/empty segments, no `:`
 * (drive letters, URL schemes), no backslash, no control characters, NFC (macOS may report NFD names).
 */
export function pathProblem(p: string): TextProblem | null {
  if (p.length === 0) return { code: 'invalid-path', message: 'path is empty' };
  if (p.length > MAX_PATH_LENGTH) return { code: 'invalid-path', message: `path is longer than ${MAX_PATH_LENGTH}` };
  if (CONTROL.test(p)) return { code: 'control-character', message: 'path contains a control character' };
  if (p.startsWith('/') || p.startsWith('\\') || /^[A-Za-z]:/.test(p) || p.startsWith('~'))
    return { code: 'absolute-path', message: 'path must be relative to the project root' };
  if (p.split(/[/\\]/).includes('..')) return { code: 'path-traversal', message: 'path contains a ".." segment' };
  if (p.includes('\\')) return { code: 'invalid-path', message: 'path must use "/" as the separator' };
  if (p.includes(':')) return { code: 'invalid-path', message: 'path must not contain ":"' };
  if (p.split('/').some((s) => s === '' || s === '.'))
    return { code: 'invalid-path', message: 'path must be normalized (no empty or "." segments, no trailing "/")' };
  if (p !== p.normalize('NFC')) return { code: 'invalid-path', message: 'path must be in Unicode NFC' };
  return null;
}

/** Checks a label or attribute string: one line, no markup, no executable URL. */
export function safeTextProblem(s: string): TextProblem | null {
  if (CONTROL.test(s)) return { code: 'control-character', message: 'text contains a control character' };
  if (/[<>]/.test(s)) return { code: 'markup-in-text', message: 'text must not contain "<" or ">" (no HTML)' };
  if (EXECUTABLE_URL.test(s)) return { code: 'markup-in-text', message: 'text must not be an executable URL' };
  if (s !== s.trim()) return { code: 'schema', message: 'text must not start or end with whitespace' };
  return null;
}

/** Normalizes a path reported by a tool (`./a\\b.ts` -> `a/b.ts`) and checks it. Absolute paths are never converted. */
export function toContractPath(raw: string): { ok: true; path: string } | { ok: false; problem: TextProblem } {
  let p = raw.normalize('NFC').replace(/\\/g, '/');
  if (!p.startsWith('/')) p = p.replace(/\/{2,}/g, '/');
  p = p
    .split('/')
    .filter((s) => s !== '.')
    .join('/');
  const problem = pathProblem(p);
  return problem ? { ok: false, problem } : { ok: true, path: p };
}

const refineWith =
  (check: (s: string) => TextProblem | null) =>
  (s: string, ctx: z.RefinementCtx): void => {
    const problem = check(s);
    if (problem) ctx.addIssue({ code: 'custom', message: problem.message, params: { reason: problem.code } });
  };

export const RelPathSchema = z.string().superRefine(refineWith(pathProblem));

/** Label or attribute text (one line, no markup). */
export const safeText = (max: number) => z.string().min(1).max(max).superRefine(refineWith(safeTextProblem));

/** Diagnostic message: plain text (tabs and line feeds allowed). Consumers must render it as text, never as HTML. */
export const MessageSchema = z
  .string()
  .min(1)
  .max(4000)
  .superRefine(
    refineWith((s) => (CONTROL_EXCEPT_TAB_LF.test(s) ? { code: 'control-character', message: 'message contains a control character' } : null)),
  );

export const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
export const IdentifierSchema = z.string().max(256).regex(IDENTIFIER, 'must be an identifier');
export const DottedIdentifierSchema = z
  .string()
  .max(512)
  .regex(/^[A-Za-z_$][A-Za-z0-9_$]*(?:\.[A-Za-z_$][A-Za-z0-9_$]*)*$/, 'must be dot-separated identifiers');
export const SqlIdentifierSchema = z.string().max(128).regex(/^[A-Za-z_][A-Za-z0-9_$]*$/, 'must be an SQL identifier');
export const SqlTypeSchema = z
  .string()
  .max(64)
  .regex(/^[A-Za-z][A-Za-z0-9_]*(?: [A-Za-z][A-Za-z0-9_]*)*(?:\([0-9]+(?:, ?[0-9]+)?\))?$/, 'must be an SQL type name');
export const NPM_PACKAGE_NAME = /^(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/;
export const PYPI_PACKAGE_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?$/;
/** Module specifier as written in the source (`./a.css`, `react`, `@/lib/x`, `./icon.svg?url`). */
export const SpecifierSchema = z
  .string()
  .min(1)
  .max(512)
  .regex(/^[^\t\n\v\f\r<>"'`\\]+$/, 'specifier must not contain line breaks, tabs, quotes, backslash or "<>"')
  .superRefine(refineWith(safeTextProblem));
/** Route pattern (`/todos/:id`, `/api/*`). */
export const RoutePatternSchema = z
  .string()
  .max(512)
  .regex(/^\/[A-Za-z0-9_\-./:*$[\]{}()?+~@!,;=%]*$/, 'route pattern must start with "/" and use URL path characters');
