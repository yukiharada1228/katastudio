import * as lib from './index.ts';

// @ts-expect-error -- `format` is exported by both modules, so the star re-export drops it
export const text: string = lib.format(1);
