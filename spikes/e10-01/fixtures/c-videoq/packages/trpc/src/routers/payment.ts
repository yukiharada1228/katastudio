import { publicProcedure, t } from '../init.ts';
import { paymentInputSchemas } from '../inputs/payment.ts';
import { outputSchemas } from '../outputs.ts';

export const paymentRouter = t.router({
  byBooking: publicProcedure
    .input(paymentInputSchemas['payment.byBooking'])
    .output(outputSchemas['payment.byBooking'])
    .query(({ ctx, input }) => ctx.call('payment.byBooking', input)),
});
