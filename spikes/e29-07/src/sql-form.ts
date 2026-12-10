// ADR-019 allowed `sql` tag forms, decided on the template text alone plus the kind of each
// interpolation (the type-aware part is done by checker.ts). Pure function: no TypeScript needed.

export type InterpolationKind = 'column' | 'sql' | 'placeholder' | 'primitive' | 'other' | 'unresolved';

export type SqlFormRule =
  | 'db-policy/sql-statement'
  | 'db-policy/sql-forbidden-token'
  | 'db-policy/sql-unsupported-function'
  | 'db-policy/sql-bare-identifier'
  | 'db-policy/sql-db-clock'
  | 'db-policy/sql-replaceable'
  | 'db-policy/sql-interpolation'
  | 'db-policy/unresolved';

export interface SqlFormIssue {
  ruleId: SqlFormRule;
  api: string;
  message: string;
}

export interface SqlFormResult {
  /** E = expression form, K = constant form, null = not an allowed form */
  form: 'E' | 'K' | null;
  issues: SqlFormIssue[];
}

/** SQLite scalar functions that have no Drizzle builder and only compute a value (ADR-019 A-1). */
export const ALLOWED_FUNCTIONS: ReadonlySet<string> = new Set([
  'coalesce', 'ifnull', 'nullif', 'iif',
  'abs', 'round', 'length', 'lower', 'upper', 'trim', 'ltrim', 'rtrim', 'substr', 'substring',
  'instr', 'replace', 'hex', 'typeof', 'printf', 'format',
  'unixepoch', 'strftime', 'julianday', 'date', 'time', 'datetime', 'timediff',
  'json', 'json_extract', 'json_type', 'json_valid', 'json_array_length', 'json_quote',
]);

/** Keywords that turn a fragment into (part of) a statement or a FROM-clause construct. */
export const STATEMENT_KEYWORDS: ReadonlySet<string> = new Set([
  'SELECT', 'INSERT', 'UPDATE', 'DELETE', 'REPLACE', 'UPSERT', 'CREATE', 'DROP', 'ALTER', 'PRAGMA',
  'ATTACH', 'DETACH', 'VACUUM', 'BEGIN', 'COMMIT', 'ROLLBACK', 'SAVEPOINT', 'RELEASE', 'WITH',
  'RECURSIVE', 'MATERIALIZED', 'FROM', 'JOIN', 'WHERE', 'GROUP', 'HAVING', 'ORDER', 'LIMIT', 'OFFSET',
  'UNION', 'INTERSECT', 'EXCEPT', 'VALUES', 'INTO', 'SET', 'RETURNING', 'ANALYZE', 'REINDEX', 'EXPLAIN',
  'TRIGGER', 'INDEX', 'TABLE', 'VIEW', 'CONFLICT', 'DO', 'OVER', 'WINDOW', 'TRANSACTION',
]);

/** Operators for which Drizzle has a typed builder (inArray, like, between, exists, ...). */
export const BUILDER_OPERATOR_KEYWORDS: ReadonlySet<string> = new Set([
  'IN', 'LIKE', 'GLOB', 'BETWEEN', 'EXISTS', 'MATCH', 'REGEXP', 'ESCAPE', 'COLLATE',
]);

const EXPRESSION_KEYWORDS: ReadonlySet<string> = new Set([
  'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'CAST', 'AS', 'AND', 'OR', 'NOT', 'IS', 'NULL', 'TRUE', 'FALSE',
]);
const CAST_TYPES: ReadonlySet<string> = new Set(['INTEGER', 'REAL', 'TEXT', 'BLOB', 'NUMERIC']);
const DB_CLOCK_LITERALS: ReadonlySet<string> = new Set(['now', 'localtime', 'utc']);

type Token =
  | { t: 'interp'; i: number }
  | { t: 'num'; v: string }
  | { t: 'str'; v: string }
  | { t: 'ident'; v: string }
  | { t: 'op'; v: string };

const OPERATORS = ['||', '<=', '>=', '<>', '!=', '==', '=', '<', '>', '+', '-', '*', '/', '%', '(', ')', ','];

function tokenize(parts: readonly string[]): { tokens: Token[]; bad: string[] } {
  const tokens: Token[] = [];
  const bad: string[] = [];
  parts.forEach((part, idx) => {
    let i = 0;
    while (i < part.length) {
      const c = part[i]!;
      if (/\s/.test(c)) { i++; continue; }
      if (part.startsWith('--', i) || part.startsWith('/*', i)) { bad.push(part.slice(i, i + 2)); i += 2; continue; }
      if (c === "'") {
        let j = i + 1;
        let v = '';
        let closed = false;
        while (j < part.length) {
          if (part[j] === "'") {
            if (part[j + 1] === "'") { v += "'"; j += 2; continue; }
            closed = true;
            break;
          }
          v += part[j];
          j++;
        }
        // an unterminated literal would swallow an interpolation: never allowed
        if (!closed) { bad.push("unterminated '"); break; }
        tokens.push({ t: 'str', v });
        i = j + 1;
        continue;
      }
      const num = /^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(part.slice(i));
      if (num) { tokens.push({ t: 'num', v: num[0] }); i += num[0].length; continue; }
      const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(part.slice(i));
      if (id) { tokens.push({ t: 'ident', v: id[0] }); i += id[0].length; continue; }
      const op = OPERATORS.find((o) => part.startsWith(o, i));
      if (op) { tokens.push({ t: 'op', v: op }); i += op.length; continue; }
      bad.push(c); // ; " ` [ ] ? : @ $ . and anything else
      i++;
    }
    if (idx < parts.length - 1) tokens.push({ t: 'interp', i: idx });
  });
  return { tokens, bad };
}

export interface SqlFormOptions {
  /** schema files may use DB-clock defaults, e.g. DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) */
  allowDbClock?: boolean;
  /**
   * the source (raw) text of each literal part, TemplateStringsArray.raw. Any backslash in the source is
   * rejected: a JS escape (\x27, \u0027, \', line continuation) makes the evaluated string differ from
   * what a reader or a source-level check sees, so the evaluated string could close a quote and inject SQL.
   */
  rawParts?: readonly string[];
}

/**
 * Classify one `sql` tagged template.
 * The lexical rules apply to the EVALUATED (cooked) strings, which is what Drizzle's sql tag turns into
 * StringChunks (drizzle-orm sql/sql.js: `new StringChunk(strings[i])`); a cooked part that is undefined
 * (invalid escape in a tagged template) is rejected.
 * @param parts the cooked literal parts (the TemplateStringsArray itself), length = interpolations + 1

 * @param kinds the kind of each interpolation
 */
export function classifySqlTemplate(
  parts: readonly (string | undefined)[],
  kinds: readonly InterpolationKind[],
  options: SqlFormOptions = {},
): SqlFormResult {
  const issues: SqlFormIssue[] = [];
  const add = (ruleId: SqlFormRule, api: string, message: string): void => {
    if (!issues.some((x) => x.ruleId === ruleId && x.api === api)) issues.push({ ruleId, api, message });
  };
  if ((options.rawParts ?? []).some((r) => r.includes('\\')) || parts.some((p) => p === undefined)) {
    add('db-policy/sql-forbidden-token', 'token:\\', 'escape sequences (backslash) are not allowed in an sql fragment: the evaluated SQL would differ from the source text');
  }
  const { tokens, bad } = tokenize(parts.map((p) => p ?? ''));
  for (const b of bad) add('db-policy/sql-forbidden-token', `token:${b}`, `token ${JSON.stringify(b)} is not allowed in an sql fragment`);

  let expressionConstruct = false;
  let castDepth = 0;
  const parenStack: boolean[] = []; // true = paren opened by CAST
  tokens.forEach((tok, k) => {
    const next = tokens[k + 1];
    if (tok.t === 'interp') {
      const kind = kinds[tok.i] ?? 'unresolved';
      if (kind === 'unresolved') add('db-policy/unresolved', `interp:${tok.i}`, `interpolation #${tok.i} has an unresolved type (any/unknown)`);
      else if (kind === 'other') add('db-policy/sql-interpolation', `interp:${tok.i}`, `interpolation #${tok.i} must be a column, SQL, placeholder or primitive value`);
      return;
    }
    if (tok.t === 'str') {
      if (DB_CLOCK_LITERALS.has(tok.v.trim().toLowerCase()) && !options.allowDbClock) {
        add('db-policy/sql-db-clock', `literal:${tok.v.trim().toLowerCase()}`, `'${tok.v}' reads the DB clock; bind the time from the Clock port instead`);
      }
      return;
    }
    if (tok.t === 'num') return;
    if (tok.t === 'op') {
      if (tok.v === '(') {
        const prev = tokens[k - 1];
        parenStack.push(prev?.t === 'ident' && prev.v.toUpperCase() === 'CAST');
        if (parenStack[parenStack.length - 1]) castDepth++;
      } else if (tok.v === ')') {
        if (parenStack.pop()) castDepth--;
      } else if (['||', '+', '-', '*', '/', '%'].includes(tok.v)) {
        expressionConstruct = true;
      }
      return;
    }
    // identifier
    const upper = tok.v.toUpperCase();
    const isCall = next?.t === 'op' && next.v === '(';
    if (STATEMENT_KEYWORDS.has(upper)) { add('db-policy/sql-statement', `keyword:${upper}`, `${upper} makes the fragment a statement/clause; use the query builder`); return; }
    if (BUILDER_OPERATOR_KEYWORDS.has(upper)) { add('db-policy/sql-replaceable', `keyword:${upper}`, `${upper} has a Drizzle operator (inArray, like, between, exists, ...)`); return; }
    if (EXPRESSION_KEYWORDS.has(upper)) {
      if (upper === 'CASE' || (upper === 'CAST' && isCall)) expressionConstruct = true;
      if (upper === 'AS' && castDepth === 0) add('db-policy/sql-statement', 'keyword:AS', 'AS is only allowed inside CAST(... AS type); alias with .as()');
      return;
    }
    if (isCall) {
      if (ALLOWED_FUNCTIONS.has(tok.v.toLowerCase())) { expressionConstruct = true; return; }
      add('db-policy/sql-unsupported-function', `function:${tok.v.toLowerCase()}`, `${tok.v}() is not in the ADR-019 function allowlist`);
      return;
    }
    if (CAST_TYPES.has(upper) && castDepth > 0) return;
    add('db-policy/sql-bare-identifier', `identifier:${tok.v}`, `bare identifier ${tok.v}: interpolate the Drizzle column instead`);
  });

  if (issues.length > 0) return { form: null, issues };

  // constant form K: exactly one literal / NULL / primitive interpolation (optionally a negative number)
  const only = tokens.length === 1 ? tokens[0]! : tokens.length === 2 && tokens[0]!.t === 'op' && tokens[0]!.v === '-' && tokens[1]!.t === 'num' ? tokens[1]! : null;
  if (only && (only.t === 'num' || only.t === 'str' || (only.t === 'ident' && only.v.toUpperCase() === 'NULL') || (only.t === 'interp' && (kinds[only.i] === 'primitive' || kinds[only.i] === 'placeholder')))) {
    return { form: 'K', issues };
  }
  if (expressionConstruct) return { form: 'E', issues };
  const what = tokens.length === 1 && tokens[0]!.t === 'interp' ? 'wraps an existing SQL/column value' : 'only uses operators Drizzle provides (eq, and, or, not, isNull, gt, ...)';
  add('db-policy/sql-replaceable', 'sql-tag', `this sql fragment ${what}; use the builder`);
  return { form: null, issues };
}
