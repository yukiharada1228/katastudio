import { bookingInputSchemas } from './booking.ts';
import { paymentInputSchemas } from './payment.ts';

/** Aggregate of every procedure input (VideoQ: inputs/index.ts lists all contexts). */
export const inputSchemas = { ...bookingInputSchemas, ...paymentInputSchemas };
