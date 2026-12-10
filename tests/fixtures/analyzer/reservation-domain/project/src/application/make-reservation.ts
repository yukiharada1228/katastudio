import { reservationId } from '../domain/reservation/reservation-id.ts';
import { reserve, type Reservation } from '../domain/reservation/reservation.ts';

export function makeReservation(raw: { id: string; roomName: string; guests: number }): Reservation {
  return reserve(reservationId(raw.id), raw.roomName, raw.guests);
}
