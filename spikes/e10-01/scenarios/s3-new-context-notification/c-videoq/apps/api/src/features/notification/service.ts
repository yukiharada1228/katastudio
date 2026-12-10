import type { Notice } from '../../domain/notification/notice.ts';
import type { NoticesRepository } from '../../persistence/contracts/notices.ts';

export function createNotificationService(deps: { readonly repository: NoticesRepository }) {
  return {
    async list(input: { bookingId: string }): Promise<Notice[]> {
      return deps.repository.listByBooking(input.bookingId);
    },
  };
}

export type NotificationService = ReturnType<typeof createNotificationService>;
