import { TRPCError } from '@trpc/server';
import type { Result } from '../../../../../packages/domain/src/result.ts';
import type { ProcedureHandlers, ProcedureName } from '../../../../../packages/trpc/src/index.ts';

export type HandlersFor<P extends string> = {
  [N in ProcedureName as N extends `${P}.${string}` ? N : never]: ProcedureHandlers[N];
};

export function unwrap<T, E extends { readonly kind: string }>(r: Result<T, E>): T {
  if (r.ok) return r.value;
  throw new TRPCError({ code: r.error.kind === 'not-found' ? 'NOT_FOUND' : 'BAD_REQUEST', message: r.error.kind });
}
