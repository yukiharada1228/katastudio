import { type TodoRepository } from '@app/domain/ports';
import type { Todo } from '@app/domain';
import { todos } from '../db/schema';

/** Adapter */
export class DrizzleTodoRepository implements TodoRepository {
  readonly table = todos;
  async findById(_id: Todo['id']): Promise<Todo | undefined> {
    return undefined;
  }
  async save(_todo: Todo): Promise<void> {}
}
