export type TodoId = number & { readonly __brand: 'TodoId' };
export const toTodoId = (n: number): TodoId => n as TodoId;
