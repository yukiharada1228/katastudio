import type { NotificationService } from '../../features/notification/service.ts';
import type { HandlersFor } from './shared.ts';

export function notificationHandlers(service: NotificationService): HandlersFor<'notification'> {
  return {
    'notification.list': (input) => service.list(input),
  };
}
