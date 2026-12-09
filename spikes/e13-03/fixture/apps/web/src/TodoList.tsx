import { useState } from 'react';
import type { Todo } from '@app/domain';
import { client } from './client';

export function TodoList({ title }: { title: string }) {
  const [items, setItems] = useState<readonly Todo[]>([]);
  const reload = async () => {
    await client.todo.list.query();
    setItems([]);
  };
  return (
    <section>
      <h1 onClick={() => void reload()}>{title}</h1>
      <ul>
        {items.map((t) => (
          <li key={t.id}>{t.title}</li>
        ))}
      </ul>
    </section>
  );
}
