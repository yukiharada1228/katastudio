/// <reference path="./globals.d.ts" />
import './side.ts';
import type { A } from './types.ts';
import { type B } from './types.ts';
export { c } from './values.ts';
export type { A as A2 } from './types.ts';

/** @import { A as A3 } from './types.ts' */

export type T = import('./types.ts').A | A | B;
export const lazy = (): Promise<unknown> => import('./values.ts');
