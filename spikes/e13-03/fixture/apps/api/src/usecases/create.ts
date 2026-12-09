import { makeTodo, area, type Shape } from '@app/domain';
import { ids } from '@app/domain';

export function createWithShape(title: string, shape: Shape) {
  return { todo: makeTodo(ids.toTodoId(Math.round(area(shape))), title), shape };
}
