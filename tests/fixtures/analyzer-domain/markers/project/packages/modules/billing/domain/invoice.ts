// E15-01 addition: a second context. `Money` has the same name as booking's; elements are told apart by declaration.
import type { Entity, Operation, State, ValueObject } from '../../../shared/domain-kit.ts';
import { ok } from '../../../shared/result.ts';

export type Money = ValueObject<'Money', number & { readonly __brand: 'BillingMoney' }>;
export type OpenInvoice = State<'Invoice', { readonly status: 'open'; readonly total: Money }>;
export type PaidInvoice = State<'Invoice', { readonly status: 'paid'; readonly total: Money }>;
export type Invoice = Entity<'Invoice', OpenInvoice | PaidInvoice>;

export const payInvoice: Operation<OpenInvoice, PaidInvoice, never> = (invoice) => ok({ ...invoice, status: 'paid' });

// exported under another name (`export { a as b }`): the element carries the exported name
const issue: Operation<{ readonly total: number }, OpenInvoice, never> = (input) => ok({ status: 'open', total: input.total as Money });
export { issue as issueInvoice };
