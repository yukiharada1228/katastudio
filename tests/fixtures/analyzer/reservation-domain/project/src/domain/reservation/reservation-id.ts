export type ReservationId = string & { readonly brand: 'ReservationId' };

export function reservationId(value: string): ReservationId {
  return value as ReservationId;
}
