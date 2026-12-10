// A declaration whose marker does not resolve (the import points to a missing file): it may or may not be a
// marker, so it is reported as unresolved (a warning, the report is partial), never classified by its name.
import type { Entity } from './missing-kit.ts';
import type { Operation, State } from '../../../shared/domain-kit.ts';
import { ok } from '../../../shared/result.ts';
import type { Missing } from './missing-types.ts';

export type Order = Entity<'Order', { readonly id: string }>;

export type OpenOrder = State<'Order', { readonly status: 'open'; readonly id: string }>;
export type ClosedOrder = State<'Order', { readonly status: 'closed'; readonly id: string }>;

// the input does not resolve: no edge from it (and no guessed creation); the output edge still needs a known input
export const closeOrder: Operation<Missing, ClosedOrder, never> = (o) => ok({ status: 'closed', id: String(o) });

// a state member and an unresolvable member of one input union: the state's edge is kept, the other is reported
export const archiveOrder: Operation<OpenOrder | Missing, ClosedOrder, never> = () => ok({ status: 'closed', id: 'x' });
