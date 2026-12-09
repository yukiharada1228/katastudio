// Discriminated union whose members are named interfaces (not inline type literals).
export interface Circle {
  readonly kind: 'circle';
  readonly radius: number;
}
export interface Square {
  readonly kind: 'square';
  readonly side: number;
}
export type Shape = Circle | Square;

export function area(shape: Shape): number {
  return shape.kind === 'circle' ? Math.PI * shape.radius ** 2 : shape.side ** 2;
}
