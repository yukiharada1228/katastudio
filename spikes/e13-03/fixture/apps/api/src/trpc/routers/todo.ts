import { z } from 'zod';
import { createTodo, ids } from '@app/domain';
import { publicProcedure, router } from '../init';

export const todoRouter = router({
  list: publicProcedure.query(() => [] as string[]),
  create: publicProcedure
    .input(z.object({ title: z.string().min(1) }))
    .mutation(({ input }) => createTodo(ids.toTodoId(1), input.title)),
});
