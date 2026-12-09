import type { Todo } from './model/todo';
import type { TodoId } from '../ids';

/** Port */
export interface TodoRepository {
  findById(id: TodoId): Promise<Todo | undefined>;
  save(todo: Todo): Promise<void>;
}
