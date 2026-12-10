// Registered exception EX-0001 (fixture): node:sqlite for a consistent local D1 backup (E26-05 / ADR-017 condition 7).
import { DatabaseSync } from 'node:sqlite'; // expect-excepted: db-policy/driver-import

export function openReadOnly(file: string) {
  return new DatabaseSync(file, { readOnly: true });
}
