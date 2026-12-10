export type BookingError =
  | { readonly kind: 'invalid-amount' }
  | { readonly kind: 'invalid-id' }
  | { readonly kind: 'not-pending'; readonly status: string }
  | { readonly kind: 'already-cancelled' };

// An error whose name does not end with "Error".
export interface SlotUnavailable {
  readonly slot: string;
  readonly reason: 'closed' | 'full';
}
