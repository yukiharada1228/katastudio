import type { TodoId } from '../../ids';

export type TodoStatus =
  | { readonly kind: 'open' }
  | { readonly kind: 'done'; readonly doneAt: Date }
  | { readonly kind: 'archived'; readonly reason: string };

export type TodoEvent =
  | { type: 'created'; id: TodoId }
  | { type: 'completed'; id: TodoId; at: Date };

export interface Todo {
  readonly id: TodoId;
  readonly title: string;
  readonly status: TodoStatus;
}

export function createTodo(id: TodoId, title: string): Todo {
  return { id, title, status: { kind: 'open' } };
}

export function completeTodo(todo: Todo, at: Date): { todo: Todo; event: TodoEvent } {
  return { todo: { ...todo, status: { kind: 'done', doneAt: at } }, event: { type: 'completed', id: todo.id, at } };
}
