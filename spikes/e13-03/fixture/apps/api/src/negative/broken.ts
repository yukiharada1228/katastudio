// Negative fixture: type errors and an unresolved import (must be reported as unresolved, not guessed).
import { nothing } from './does-not-exist';
import { createTodo } from '@app/domain';

const n: number = 'not a number';
export const t = createTodo(n, 123);
export const x = nothing;
