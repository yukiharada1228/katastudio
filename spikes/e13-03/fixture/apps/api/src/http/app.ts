import { Hono } from 'hono';
import { DrizzleTodoRepository } from '../adapters/drizzle-todo-repository';

const api = new Hono();
api.get('/todos/:id', (c) => c.json({ id: c.req.param('id') }));

export const app = new Hono();
app.get('/health', (c) => c.text('ok'));
app.post('/todos', async (c) => {
  const repo = new DrizzleTodoRepository();
  await repo.save(await c.req.json());
  return c.body(null, 201);
});
app.route('/api', api);

// chained registration (Hono RPC style)
const rpc = new Hono();
export const rpcRoutes = rpc.get('/a', (c) => c.text('a')).post('/b', (c) => c.text('b'));
app.route('/rpc', rpcRoutes);

export async function loadLazy() {
  const m = await import('./lazy');
  return m.lazyValue;
}
