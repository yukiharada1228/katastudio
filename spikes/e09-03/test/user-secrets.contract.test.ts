// The extracted VideoQ repository contract, run against the extracted D1 repository on workerd's D1.
import { eq } from "drizzle-orm";
import { createD1Connection } from "../app/apps/api/src/db/d1/connection";
import { users } from "../app/apps/api/src/db/schema/sqlite";
import { createD1UserSecretsRepository } from "../app/apps/api/src/persistence/d1/user-secrets";
import { createD1Fixture } from "../app/apps/api/test/persistence/d1-fixture";
import { userSecretsContract } from "../app/apps/api/test/persistence/contracts/user-secrets.contract";

userSecretsContract("D1 (workerd, Drizzle 1.0.0-rc.6)", async () => {
  const fixture = await createD1Fixture();
  const db = createD1Connection(fixture.database);
  return {
    repository: createD1UserSecretsRepository(fixture.database),
    async createUser(id, encryptedValue) {
      await db.insert(users).values({ id, email: `${id}@example.test`, searchapiApiKeyEncrypted: encryptedValue });
    },
    async readStoredCredential(id) {
      const [row] = await db.select({ v: users.searchapiApiKeyEncrypted }).from(users).where(eq(users.id, id));
      return row?.v ?? null;
    },
    dispose: () => fixture.dispose(),
  };
});
