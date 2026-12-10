// The interim rule of ADR-016 condition (3) (E26-04 -> E26-02): a migration that contains any of the statements
// below is never applied automatically, whether or not a foreign key is involved. On D1 a migration runs in one
// implicit transaction where `PRAGMA foreign_keys=OFF` has no effect, so drizzle-kit's table rebuild
// (`__new_X` + DROP + RENAME) and any DROP / REPLACE / DELETE can run ON DELETE actions and silently remove or
// change child rows. This is a plain text check on purpose: E27-01 replaces it with the foreign-key-aware rules.
// What to do instead: docs/spikes/E26-04.md, safe procedure R2.

export interface SqlFlag {
  /** Rule id, stable for tools. */
  readonly rule: "drop-table" | "rebuilt-table" | "foreign-keys-pragma" | "replace" | "delete";
  /** 1-based line in migration.sql. */
  readonly line: number;
  /** The matched text. */
  readonly text: string;
}

const RULES: readonly { rule: SqlFlag["rule"]; pattern: RegExp }[] = [
  { rule: "drop-table", pattern: /\bDROP\s+TABLE\b/gi },
  { rule: "rebuilt-table", pattern: /__new_/gi },
  // Any spelling of the pragma (`=OFF`, `= 0`, `false`, `=ON`, schema-qualified) is flagged: the OFF form is the
  // one that matters, and drizzle-kit writes it together with `=ON` around a rebuild.
  { rule: "foreign-keys-pragma", pattern: /\bPRAGMA\s+(?:[A-Za-z_]\w*\.)?foreign_keys\b/gi },
  // `REPLACE INTO`, `INSERT OR REPLACE`, `UPDATE OR REPLACE`, `ON CONFLICT REPLACE` and the replace() function alike.
  { rule: "replace", pattern: /\bREPLACE\b/gi },
  // `DELETE FROM` and anything else, except the `ON DELETE <action>` clause of a foreign key definition, which
  // deletes nothing by itself (the same exception as ADR-016's E26-01 rule (a)).
  { rule: "delete", pattern: /(?<!\bON\s+)\bDELETE\b/gi },
];

/**
 * The SQL with comments replaced by spaces (newlines kept, so line numbers stay). Quoted text (`'…'`, `"…"`,
 * `` `…` ``, `[…]`) is kept, so a keyword inside a string or an identifier is still flagged (the safe side), and a
 * `--` inside a string does not hide the rest of the line.
 */
export function withoutComments(sql: string): string {
  let out = "";
  let i = 0;
  const blank = (s: string) => s.replace(/[^\n]/g, " ");
  while (i < sql.length) {
    const c = sql[i] ?? "";
    const next = sql[i + 1] ?? "";
    if (c === "-" && next === "-") {
      const end = sql.indexOf("\n", i);
      const stop = end === -1 ? sql.length : end;
      out += blank(sql.slice(i, stop));
      i = stop;
    } else if (c === "/" && next === "*") {
      const end = sql.indexOf("*/", i + 2);
      const stop = end === -1 ? sql.length : end + 2;
      out += blank(sql.slice(i, stop));
      i = stop;
    } else if (c === "'" || c === '"' || c === "`" || c === "[") {
      const close = c === "[" ? "]" : c;
      let j = i + 1;
      for (;;) {
        const k = sql.indexOf(close, j);
        if (k === -1) {
          j = sql.length;
          break;
        }
        // A doubled quote is an escaped quote inside the string ('it''s').
        if (close !== "]" && sql[k + 1] === close) {
          j = k + 2;
          continue;
        }
        j = k + 1;
        break;
      }
      out += sql.slice(i, j);
      i = j;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/** Every statement of `sql` that keeps the migration from being applied automatically, in order of appearance. */
export function sqlFlags(sql: string): SqlFlag[] {
  const code = withoutComments(sql);
  const flags: SqlFlag[] = [];
  for (const { rule, pattern } of RULES) {
    for (const m of code.matchAll(pattern)) {
      const line = code.slice(0, m.index).split("\n").length;
      flags.push({ rule, line, text: m[0] });
    }
  }
  return flags.sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule));
}

/** One line per flag, for people: `line 3: DROP TABLE (drop-table)`. */
export function describeFlags(flags: readonly SqlFlag[]): string[] {
  return flags.map((f) => `line ${f.line}: ${f.text} (${f.rule})`);
}
