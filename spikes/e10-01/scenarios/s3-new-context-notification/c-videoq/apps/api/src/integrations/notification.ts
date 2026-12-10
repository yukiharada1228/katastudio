import { createNotificationService } from '../features/notification/service.ts';
import type { Persistence } from './persistence.ts';

export function notificationService(p: Persistence) {
  return createNotificationService({ repository: p.notices });
}
