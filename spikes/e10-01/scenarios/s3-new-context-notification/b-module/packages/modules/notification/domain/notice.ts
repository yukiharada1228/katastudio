export interface Notice {
  readonly id: string;
  readonly bookingId: string;
  readonly message: string;
}

export function noticeFor(id: string, bookingId: string, slot: string): Notice {
  return { id, bookingId, message: `Booking for ${slot} is confirmed` };
}
