import type { Db } from '../db/d1/connection.ts';
import type { BookingsRepository } from '../persistence/contracts/bookings.ts';
import type { PaymentsRepository } from '../persistence/contracts/payments.ts';
import { createD1BookingsRepository } from '../persistence/d1/bookings.ts';
import { createD1PaymentsRepository } from '../persistence/d1/payments.ts';
import { createMemoryBookingsRepository } from '../persistence/memory/bookings.ts';
import { createMemoryPaymentsRepository } from '../persistence/memory/payments.ts';

export interface Persistence {
  readonly bookings: BookingsRepository;
  readonly payments: PaymentsRepository;
}

export const d1Persistence = (db: Db): Persistence => ({ bookings: createD1BookingsRepository(db), payments: createD1PaymentsRepository(db) });
export const memoryPersistence = (): Persistence => ({ bookings: createMemoryBookingsRepository(), payments: createMemoryPaymentsRepository() });
