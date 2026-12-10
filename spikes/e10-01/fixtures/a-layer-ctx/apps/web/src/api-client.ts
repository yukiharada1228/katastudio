import { createTRPCClient, httpBatchLink } from '@trpc/client';
import type { AppRouter } from '../../api/src/router.ts';

export const client = createTRPCClient<AppRouter>({ links: [httpBatchLink({ url: '/trpc' })] });
