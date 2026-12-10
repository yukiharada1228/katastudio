// Registered exception EX-0001 (fixture only, not a real approval): node:sqlite for a consistent local D1 backup,
// the E26-05 / ADR-017 condition (7) candidate that E27-02 has to register and get approved (ADR-019 D-5).
import { DatabaseSync } from 'node:sqlite'; // expect-excepted: db-policy/driver-import

export function openReadOnly(file: string) {
  return new DatabaseSync(file, { readOnly: true });
}
