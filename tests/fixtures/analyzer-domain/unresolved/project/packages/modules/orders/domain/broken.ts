// A syntax error: the file's declarations are not known (domain/file/parse-error), the report is partial.
import type { State } from '../../../shared/domain-kit.ts';

export type HeldOrder = State<'Order', { readonly status: 'held' }>;

export const broken = (;
