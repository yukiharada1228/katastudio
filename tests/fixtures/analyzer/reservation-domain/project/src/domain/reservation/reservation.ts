import type { ReservationId } from './reservation-id.ts';

export interface Reservation {
  readonly id: ReservationId;
  readonly roomName: string;
  readonly guests: number;
}

export class TooManyGuestsError extends Error {}

export function reserve(id: ReservationId, roomName: string, guests: number): Reservation {
  if (guests > 4) throw new TooManyGuestsError(roomName);
  return { id, roomName, guests };
}
