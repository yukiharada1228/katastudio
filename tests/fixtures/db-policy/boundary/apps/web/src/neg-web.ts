// Negative (Presentation): a screen that names the database type of the composition root. expect: arch/dep/web-type-only persistence-file
import type { Db } from '../../api/src/composition.ts';

export type ScreenData = Awaited<ReturnType<Db['select']>>;
