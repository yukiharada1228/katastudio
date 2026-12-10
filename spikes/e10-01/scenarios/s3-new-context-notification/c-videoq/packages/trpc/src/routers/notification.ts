import { publicProcedure, t } from '../init.ts';
import { notificationInputSchemas } from '../inputs/notification.ts';
import { outputSchemas } from '../outputs.ts';

export const notificationRouter = t.router({
  list: publicProcedure
    .input(notificationInputSchemas['notification.list'])
    .output(outputSchemas['notification.list'])
    .query(({ ctx, input }) => ctx.call('notification.list', input)),
});
