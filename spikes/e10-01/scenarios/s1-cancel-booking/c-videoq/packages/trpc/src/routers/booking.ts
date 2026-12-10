import { publicProcedure, t } from '../init.ts';
import { bookingInputSchemas } from '../inputs/booking.ts';
import { outputSchemas } from '../outputs.ts';

export const bookingRouter = t.router({
  create: publicProcedure
    .input(bookingInputSchemas['booking.create'])
    .output(outputSchemas['booking.create'])
    .mutation(({ ctx, input }) => ctx.call('booking.create', input)),
  confirm: publicProcedure
    .input(bookingInputSchemas['booking.confirm'])
    .output(outputSchemas['booking.confirm'])
    .mutation(({ ctx, input }) => ctx.call('booking.confirm', input)),
  cancel: publicProcedure
    .input(bookingInputSchemas['booking.cancel'])
    .output(outputSchemas['booking.cancel'])
    .mutation(({ ctx, input }) => ctx.call('booking.cancel', input)),
});
