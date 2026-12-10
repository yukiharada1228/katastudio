// Domain analysis (E15-01, ADR-007): elements declared with the type-only kit, unclassified exports, declared
// operation signatures and state transition candidates.
export * from './types.ts';
export { analyzeDomain, compareDomainDiagnostics, DOMAIN_KIT_PATH, type DomainOptions } from './analyze.ts';
