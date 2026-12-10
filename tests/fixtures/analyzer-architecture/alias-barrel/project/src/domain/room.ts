import { db } from '@/infrastructure/index.ts';

export const rooms = (): string[] => db.query('rooms');
