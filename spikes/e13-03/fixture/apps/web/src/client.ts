import { createTRPCClient, httpBatchLink } from '@trpc/client';
import type { AppRouter } from '@api/trpc/router';

export const client = createTRPCClient<AppRouter>({ links: [httpBatchLink({ url: '/trpc' })] });

export async function run() {
  const created = await client.todo.create.mutate({ title: 'hello' });
  const list = await client.todo.list.query();
  return { created, list };
}
