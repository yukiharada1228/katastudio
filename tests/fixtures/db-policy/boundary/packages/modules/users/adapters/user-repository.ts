// Positive: the Drizzle repository implements the application's port and maps rows to the domain type.
import { eq } from 'drizzle-orm';
import type { Db } from '../../../platform/db/db.ts';
import type { UserRepository } from '../application/ports.ts';
import type { User } from '../domain/user.ts';
import { users } from './schema.ts';

export function createUserRepository(db: Db): UserRepository {
  return {
    async find(id: string): Promise<User | null> {
      const [row] = await db.select({ id: users.id, email: users.email }).from(users).where(eq(users.id, id));
      return row ?? null;
    },
  };
}
