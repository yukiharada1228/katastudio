import type { TrpcContext } from '../../../packages/trpc/src/index.ts';
import { createUseCaseBus } from './application/use-case-bus.ts';
import type { Db } from './db/d1/connection.ts';
import { bookingService } from './integrations/booking.ts';
import { notificationService } from './integrations/notification.ts';
import { paymentService } from './integrations/payment.ts';
import { d1Persistence, memoryPersistence, type Persistence } from './integrations/persistence.ts';
import { bookingHandlers } from './trpc/handlers/booking.ts';
import { notificationHandlers } from './trpc/handlers/notification.ts';
import { paymentHandlers } from './trpc/handlers/payment.ts';

/** Builds the tRPC context: the use-case bus over every handler. */
function compose(p: Persistence, newId: () => string): TrpcContext {
  const handlers = { ...bookingHandlers(bookingService(p, newId)), ...paymentHandlers(paymentService(p, newId)), ...notificationHandlers(notificationService(p)) };
  return { call: createUseCaseBus(handlers) };
}

export const composeD1 = (db: Db, newId: () => string) => compose(d1Persistence(db), newId);
export const composeInMemory = (newId: () => string) => compose(memoryPersistence(), newId);
