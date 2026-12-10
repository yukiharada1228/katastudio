/** Application failures describe intent, independent of HTTP or RPC status codes. */
export type FailureKind = 'validation' | 'too_large' | 'unauthorized' | 'forbidden' | 'not_found' | 'conflict' | 'unavailable';

export class ApplicationError extends Error {
  readonly kind: FailureKind;
  readonly code: string;
  readonly details?: unknown;
  readonly expose: boolean;

  constructor(kind: FailureKind, code: string, message: string, details?: unknown, expose = true) {
    super(message);
    this.kind = kind;
    this.code = code;
    this.details = details;
    this.expose = expose;
    this.name = 'ApplicationError';
  }
}

export const notFound = (message = 'Not found', code = 'NOT_FOUND') =>
  new ApplicationError('not_found', code, message);
export const forbidden = (message: string) => new ApplicationError('forbidden', 'FORBIDDEN', message);
export const validationFailure = (message: string, code = 'VALIDATION_ERROR') =>
  new ApplicationError('validation', code, message);
export const conflict = (message: string, code = 'CONFLICT') => new ApplicationError('conflict', code, message);
export const unavailable = (message: string, code = 'SERVICE_UNAVAILABLE') =>
  new ApplicationError('unavailable', code, message);

export const tooLarge = (message: string) => new ApplicationError('too_large', 'VALIDATION_ERROR', message);
