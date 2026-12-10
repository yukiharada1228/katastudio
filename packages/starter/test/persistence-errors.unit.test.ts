// E29-01: the classification of toPersistenceError on synthetic errors (plain Node): every SQLite constraint text,
// what the target keeps (schema names only) and what it drops, nested and cyclic causes.
import { describe, expect, it } from "vitest";
import { toPersistenceError } from "../packages/platform/db/persistence-errors";

const d1 = (text: string) => new Error(`D1_ERROR: ${text}: SQLITE_CONSTRAINT`);
const wrapped = (cause: unknown) => Object.assign(new Error('Failed query: insert into "t" ("a") values (?)'), { cause });

describe("toPersistenceError", () => {
  it.each([
    ["UNIQUE constraint failed: bookings.id", "unique-violation", "bookings.id"],
    ["UNIQUE constraint failed: members.team_id, members.user_id", "unique-violation", "members.team_id, members.user_id"],
    ["FOREIGN KEY constraint failed", "foreign-key-violation", undefined],
    ["NOT NULL constraint failed: bookings.slot", "not-null-violation", "bookings.slot"],
    ["CHECK constraint failed: party_size_positive", "check-violation", "party_size_positive"],
    // A CHECK reported by its expression: the text is not a schema name list and is dropped.
    ["CHECK constraint failed: party_size > 0 AND note <> 'secret-value'", "check-violation", undefined],
  ] as const)("%s → %s", (text, kind, target) => {
    expect(toPersistenceError(wrapped(d1(text)))).toMatchObject({ kind, target });
    expect(toPersistenceError(d1(text))).toMatchObject({ kind, target });
  });

  it("anything else is unavailable, without message or cause", () => {
    for (const error of [new Error("D1_ERROR: no such table: bookings: SQLITE_ERROR"), new Error("Network connection lost."), "a string", null, undefined, { message: "UNIQUE constraint failed: x.y" }]) {
      const converted = toPersistenceError(error);
      expect(converted).toMatchObject({ name: "PersistenceError", kind: "unavailable", target: undefined, message: "Persistence failed: unavailable" });
      expect(converted.cause).toBeUndefined();
    }
  });

  it("stops on a cyclic cause chain", () => {
    const a = new Error("a");
    const b = new Error("b", { cause: a });
    a.cause = b;
    expect(toPersistenceError(a).kind).toBe("unavailable");
  });
});
