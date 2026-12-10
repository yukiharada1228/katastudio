import { db } from '../infrastructure/db.ts';

export function roomNames(): string[] {
  return db.query('select name from rooms');
}
