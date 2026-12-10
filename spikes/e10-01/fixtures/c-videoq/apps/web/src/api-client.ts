import { createTRPCClient, httpBatchLink } from '@trpc/client';
import type { AppRouter } from '../../../packages/trpc/src/index.ts';

export const client = createTRPCClient<AppRouter>({ links: [httpBatchLink({ url: '/trpc' })] });
