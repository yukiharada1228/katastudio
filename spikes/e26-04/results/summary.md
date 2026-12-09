# E26-04 results (2026-12-09T14:51:46.433Z, 78s)

```json
{
  "versions": {
    "node": "v26.13.1",
    "wrangler": "4.167.0",
    "miniflare": "5.20261123.0-beta",
    "workerd": "1.20261123.1",
    "drizzleKit": "1.0.0-rc.6",
    "drizzleOrm": "1.0.0-rc.6"
  },
  "probe": {
    "deferredViolationAtCommit": {
      "exit": 1,
      "error": "✘ [ERROR] internal error; reference = ivqt6pa29lpcu2kk3l5mf44k",
      "after": [
        [
          {
            "n": 0
          }
        ],
        [
          {
            "name": "0001_init/migration.sql"
          }
        ]
      ]
    },
    "immediateViolationFreshDb": {
      "exit": 1,
      "error": "✘ [ERROR] FOREIGN KEY constraint failed: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_FOREIGNKEY)"
    },
    "deferredViolationViaD1Execute": "\"text\": \"internal error; reference = 5bvjg9nbo33ma0olp32l1mm7\" | } | }",
    "migrationApplyExit": 0,
    "insideMigration": [
      {
        "k": "foreign_keys at start",
        "v": 1
      },
      {
        "k": "foreign_keys after OFF",
        "v": 1
      },
      {
        "k": "defer_foreign_keys at start",
        "v": 0
      },
      {
        "k": "defer_foreign_keys after ON",
        "v": 1
      },
      {
        "k": "legacy_alter_table after ON",
        "v": 1
      },
      {
        "k": "pragma_foreign_key_check rows",
        "v": 0
      }
    ],
    "nextExecuteDefaults": [
      [
        {
          "foreign_keys": 1
        }
      ],
      [
        {
          "defer_foreign_keys": 0
        }
      ],
      [
        {
          "legacy_alter_table": 0
        }
      ]
    ],
    "executeForeignKeysOffThenRead": [
      [],
      [
        {
          "foreign_keys": 1
        }
      ]
    ]
  }
}
```

| scenario | apply | parent rows | dependents lost/changed | lost / changed rows (all tables) | NOT NULL added | FK list same | fk_check rows | detector |
|---|---|---|---|---|---|---|---|---|
| R0-naive-users_c | ok | 3->3 | posts_c 4->0, comments_c 3->0 | 7 / 0 | true | true | 0 | dangerous (FOREIGN_KEYS_OFF_NOOP,DROP_FK_PARENT) |
| R0d-defer-users_c | ok | 3->3 | posts_c 4->0, comments_c 3->0 | 7 / 0 | true | true | 0 | dangerous (FOREIGN_KEYS_OFF_NOOP,DROP_FK_PARENT) |
| R1-legacy-rename-users_c | ok | 3->3 | posts_c 4->0, comments_c 3->0 | 7 / 0 | true | false | 0 | dangerous (UNSAFE_PRAGMA,DROP_FK_PARENT) |
| R2-safe-users_c | ok | 3->3 | none | 0 / 0 | true | true | 0 | requires_trial () |
| R0-naive-users_n | ok | 2->2 | posts_n 3->3 (2 changed) | 0 / 2 | true | true | 0 | dangerous (FOREIGN_KEYS_OFF_NOOP,DROP_FK_PARENT) |
| R0d-defer-users_n | ok | 2->2 | posts_n 3->3 (2 changed) | 0 / 2 | true | true | 0 | dangerous (FOREIGN_KEYS_OFF_NOOP,DROP_FK_PARENT) |
| R1-legacy-rename-users_n | ok | 2->2 | posts_n 3->3 (2 changed) | 0 / 2 | true | false | 0 | dangerous (UNSAFE_PRAGMA,DROP_FK_PARENT) |
| R2-safe-users_n | ok | 2->2 | none | 0 / 0 | true | true | 0 | requires_trial () |
| R0-naive-users_r | exit 1: ✘ [ERROR] FOREIGN KEY constraint failed: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_TRIGGER) | 2->2 | none | 0 / 0 | false | true | 0 | dangerous (FOREIGN_KEYS_OFF_NOOP,DROP_FK_PARENT) |
| R0d-defer-users_r | exit 1: ✘ [ERROR] internal error; reference = oilv4e1psngh3a9aj255o4sb | 2->2 | none | 0 / 0 | false | true | 0 | dangerous (FOREIGN_KEYS_OFF_NOOP,DROP_FK_PARENT) |
| R1-legacy-rename-users_r | exit 1: ✘ [ERROR] CHECK constraint failed: violations: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_CHECK) | 2->2 | none | 0 / 0 | false | true | 0 | dangerous (UNSAFE_PRAGMA,DROP_FK_PARENT) |
| R2-safe-users_r | ok | 2->2 | none | 0 / 0 | true | true | 0 | requires_trial () |
| R0-naive-users_a | exit 1: ✘ [ERROR] FOREIGN KEY constraint failed: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_FOREIGNKEY) | 2->2 | none | 0 / 0 | false | true | 0 | dangerous (FOREIGN_KEYS_OFF_NOOP,DROP_FK_PARENT) |
| R0d-defer-users_a | exit 1: ✘ [ERROR] internal error; reference = 4dbpsku0a96s9f52agnpskq9 | 2->2 | none | 0 / 0 | false | true | 0 | dangerous (FOREIGN_KEYS_OFF_NOOP,DROP_FK_PARENT) |
| R1-legacy-rename-users_a | exit 1: ✘ [ERROR] CHECK constraint failed: violations: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_CHECK) | 2->2 | none | 0 / 0 | false | true | 0 | dangerous (UNSAFE_PRAGMA,DROP_FK_PARENT) |
| R2-safe-users_a | ok | 2->2 | none | 0 / 0 | true | true | 0 | requires_trial () |
| R0-naive-nodes | ok | 4->1 | none | 3 / 0 | true | true | 0 | dangerous (FOREIGN_KEYS_OFF_NOOP,DROP_FK_PARENT) |
| R0d-defer-nodes | ok | 4->1 | none | 3 / 0 | true | true | 0 | dangerous (FOREIGN_KEYS_OFF_NOOP,DROP_FK_PARENT) |
| R1-legacy-rename-nodes | ok | 4->4 | none | 0 / 0 | true | true | 0 | unknown (UNSAFE_PRAGMA) |
| R2-safe-nodes | ok | 4->4 | none | 0 / 0 | true | true | 0 | requires_trial () |
| R0-naive-orgs | ok | 3->3 | members 4->0 | 4 / 0 | true | true | 0 | dangerous (FOREIGN_KEYS_OFF_NOOP,DROP_FK_PARENT) |
| R0d-defer-orgs | ok | 3->3 | members 4->0 | 4 / 0 | true | true | 0 | dangerous (FOREIGN_KEYS_OFF_NOOP,DROP_FK_PARENT) |
| R1-legacy-rename-orgs | ok | 3->3 | members 4->0 | 4 / 0 | true | false | 0 | dangerous (UNSAFE_PRAGMA,DROP_FK_PARENT) |
| R2-safe-orgs | ok | 3->3 | none | 0 / 0 | true | true | 0 | requires_trial () |
| R0-naive-notes | ok | 3->3 | none | 0 / 0 | true | true | 0 | safe (FOREIGN_KEYS_OFF_NOOP) |
| R0d-defer-notes | ok | 3->3 | none | 0 / 0 | true | true | 0 | safe (FOREIGN_KEYS_OFF_NOOP) |
| R1-legacy-rename-notes | ok | 3->3 | none | 0 / 0 | true | true | 0 | unknown (UNSAFE_PRAGMA) |
| R2-safe-notes | ok | 3->3 | none | 0 / 0 | true | true | 0 | requires_trial () |
| R0do-defer-off-users_a | ok | 2->2 | none | 0 / 0 | true | true | 0 | dangerous (FOREIGN_KEYS_OFF_NOOP,DROP_FK_PARENT,DEFER_OFF) |
| R0do-defer-off-users_c | ok | 3->3 | posts_c 4->0, comments_c 3->0 | 7 / 0 | true | true | 0 | dangerous (FOREIGN_KEYS_OFF_NOOP,DROP_FK_PARENT,DEFER_OFF) |
| R0g-guard-users_c | exit 1: ✘ [ERROR] CHECK constraint failed: after: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_CHECK) | 3->3 | none | 0 / 0 | false | true | 0 | dangerous (FOREIGN_KEYS_OFF_NOOP,DROP_FK_PARENT) |
| R0g-guard-users_n | exit 1: ✘ [ERROR] CHECK constraint failed: after: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_CHECK) | 2->2 | none | 0 / 0 | false | true | 0 | dangerous (FOREIGN_KEYS_OFF_NOOP,DROP_FK_PARENT) |
| NEG-R2-lost-parent-row-users_c | exit 1: ✘ [ERROR] CHECK constraint failed: violations: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_CHECK) | 3->3 | none | 0 / 0 | false | true | 0 | requires_trial () |
| NEG-R2-skip-restore-noguard-users_c | ok | 3->3 | comments_c 3->0 | 3 / 0 | true | true | 0 | dangerous (BACKUP_NOT_RESTORED) |
| NEG-R2-skip-restore-guard-users_c | exit 1: ✘ [ERROR] CHECK constraint failed: after: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_CHECK) | 3->3 | none | 0 / 0 | false | true | 0 | dangerous (BACKUP_NOT_RESTORED) |
| FAIL-R2-not-null-midway-users_c | exit 1: ✘ [ERROR] NOT NULL constraint failed: users_c.display_name: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_NOT | 4->4 | none | 0 / 0 | false | true | 0 | requires_trial () |
| FAIL-R0-not-null-midway-users_c | exit 1: ✘ [ERROR] NOT NULL constraint failed: __new_users_c.display_name: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAI | 4->4 | none | 0 / 0 | false | true | 0 | dangerous (FOREIGN_KEYS_OFF_NOOP,DROP_FK_PARENT) |

- post-check R2-safe-users_c: `DELETE FROM users_c WHERE id = 1; SELECT (SELECT count(*) FROM posts_c) AS posts_c, (SELECT count(*) FROM comments_c) AS comments_c;` -> [[],[{"posts_c":2,"comments_c":1}]]
- post-check R2-safe-users_n: `DELETE FROM users_n WHERE id = 1; SELECT id, user_id FROM posts_n ORDER BY id;` -> [[],[{"id":1,"user_id":null},{"id":2,"user_id":2},{"id":3,"user_id":null}]]
- post-check R2-safe-users_r: `SELECT 'restrict-probe' AS k; DELETE FROM users_r WHERE id = 1;` -> ERROR "text": "FOREIGN KEY constraint failed: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_TRIGGER)"
- post-check R2-safe-users_a: `INSERT INTO posts_a (id, user_id, title) VALUES (99, 999, 'orphan');` -> ERROR "text": "FOREIGN KEY constraint failed: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_FOREIGNKEY)"
- post-check R2-safe-nodes: `DELETE FROM nodes WHERE id = 2; SELECT id FROM nodes ORDER BY id;` -> [[],[{"id":1},{"id":3}]]
- post-check R2-safe-orgs: `DELETE FROM orgs WHERE tenant = 't1' AND code = 'a'; SELECT id FROM members ORDER BY id;` -> [[],[{"id":3},{"id":4}]]
