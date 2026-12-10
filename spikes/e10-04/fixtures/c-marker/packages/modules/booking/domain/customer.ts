// The marker imported under another name: recognition follows the alias to the kit's declaration.
import type { Entity as DeclaredEntity } from '../../../shared/domain-kit.ts';

export type Customer = DeclaredEntity<'Customer', { readonly id: string; readonly name: string }>;
