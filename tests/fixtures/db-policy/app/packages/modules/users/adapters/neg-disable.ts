// Negative fixture: an inline disable comment. A db-policy run uses ESLint's noInlineConfig, so the comment does not
// hide the finding; without it, ESLint honours the comment (a documented limit, see the plugin README).
import type { Db } from '../../../../apps/api/src/composition.ts';

export async function hidden(db: Db) {
  // eslint-disable-next-line db-policy/db-forbidden-member
  await db.transaction(async () => {}); // expect: db-policy/db-forbidden-member
}
