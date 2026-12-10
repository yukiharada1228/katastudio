export interface User {
  readonly name: string;
}

export function makeUser(name: string): User {
  return { name };
}
