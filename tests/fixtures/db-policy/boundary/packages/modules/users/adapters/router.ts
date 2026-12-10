// Negative (Presentation): the tRPC router reads the table directly. expect: arch/dep/http-adapter-no-persistence persistence-file
import { users } from './schema.ts';

export const columns = Object.keys(users);
