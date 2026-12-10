import { TRPCError, initTRPC } from '@trpc/server';
import type { Result } from '../../../packages/domain/shared/result.ts';

export const t = initTRPC.create();

/** Maps a domain error to a client error without stack traces. */
export function unwrap<T, E extends { readonly kind: string }>(r: Result<T, E>): T {
  if (r.ok) return r.value;
  throw new TRPCError({ code: r.error.kind === 'not-found' ? 'NOT_FOUND' : 'BAD_REQUEST', message: r.error.kind });
}
