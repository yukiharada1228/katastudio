import type { Db } from '../db/d1/connection.ts';
import type { BookingsRepository } from '../persistence/contracts/bookings.ts';
import type { NoticesRepository } from '../persistence/contracts/notices.ts';
import type { PaymentsRepository } from '../persistence/contracts/payments.ts';
import { createD1BookingsRepository } from '../persistence/d1/bookings.ts';
import { createD1NoticesRepository } from '../persistence/d1/notices.ts';
import { createD1PaymentsRepository } from '../persistence/d1/payments.ts';
import { createMemoryBookingsRepository } from '../persistence/memory/bookings.ts';
import { createMemoryNoticesRepository } from '../persistence/memory/notices.ts';
import { createMemoryPaymentsRepository } from '../persistence/memory/payments.ts';

export interface Persistence {
  readonly bookings: BookingsRepository;
  readonly payments: PaymentsRepository;
  readonly notices: NoticesRepository;
}

export const d1Persistence = (db: Db): Persistence => ({ bookings: createD1BookingsRepository(db), payments: createD1PaymentsRepository(db), notices: createD1NoticesRepository(db) });
export const memoryPersistence = (): Persistence => ({ bookings: createMemoryBookingsRepository(), payments: createMemoryPaymentsRepository(), notices: createMemoryNoticesRepository() });
