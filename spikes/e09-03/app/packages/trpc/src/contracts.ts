// NEW (KataStudio, E09-03). VideoQ `packages/trpc/src/contracts.ts` is not classified core/optional,
// so the procedure-map types that `context.ts` and the API handlers need are written here.
import type { z } from "zod";
import type { inputSchemas } from "./inputs";
import type { outputSchemas } from "./outputs";

type InputSchemas = typeof inputSchemas;
type OutputSchemas = typeof outputSchemas;

export type ProcedureName = keyof InputSchemas & keyof OutputSchemas;
export type RpcInputMap = { [N in ProcedureName]: z.output<InputSchemas[N]> };
export type RpcOutputMap = { [N in ProcedureName]: z.output<OutputSchemas[N]> };
export type RpcCaller = <N extends ProcedureName>(name: N, input: RpcInputMap[N]) => Promise<RpcOutputMap[N]>;
export type ProcedureHandlers = { [N in ProcedureName]: (input: RpcInputMap[N]) => Promise<RpcOutputMap[N]> };
