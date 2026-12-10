// Public entry of the notification module. Other modules and apps/* import only this file.
export { DrizzleNoticeRepository } from './adapters/drizzle-notice-repository.ts';
export { MemoryNoticeRepository } from './adapters/memory-notice-repository.ts';
export { notificationRouter } from './adapters/router.ts';
export { notices } from './adapters/schema.ts';
export type { NoticeRepository } from './application/ports.ts';
export type { Notice } from './domain/notice.ts';
