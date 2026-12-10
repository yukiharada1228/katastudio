// Public entry of the payment module. Other modules and apps/* import only this file.

export { DrizzlePaymentRepository } from './adapters/drizzle-payment-repository.ts';
export { MemoryPaymentRepository } from './adapters/memory-payment-repository.ts';
export { paymentRouter } from './adapters/router.ts';
export { payments } from './adapters/schema.ts';
export { authorizePayment } from './application/authorize-payment.ts';
export type { PaymentDeps } from './application/authorize-payment.ts';
export type { PaymentRepository } from './application/ports.ts';
export type { Payment, PaymentError } from './domain/payment.ts';
