import type { ProcedureHandlers, RpcCaller } from '../../../../packages/trpc/src/index.ts';

/** One immutable registry per composition; dispatches by procedure name. */
export function createUseCaseBus(handlers: ProcedureHandlers): RpcCaller {
  const registry: Readonly<Record<string, (input: never) => Promise<unknown>>> = Object.freeze({ ...handlers });
  return async (name, input) => {
    const handler = registry[name];
    if (!handler) throw new Error(`Unregistered use case: ${name}`);
    return (await handler(input as never)) as never;
  };
}
