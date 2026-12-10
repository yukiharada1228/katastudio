// Compat fixture (E38-07): syntax that Node's type stripping cannot run, and a type imported without `import type`.
// The pinned compiler must keep rejecting it under tsconfig.base.json (erasableSyntaxOnly, verbatimModuleSyntax), or
// the guarantee behind running scripts as `node <file>.ts` is lost.
import { Mode } from './mode.ts';

export enum Direction { Up, Down }

export class Box {
  constructor(private readonly size: number) {}
  get double(): number { return this.size * 2; }
}

export const mode: Mode = 'fast';
