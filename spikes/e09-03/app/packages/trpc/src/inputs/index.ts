// NEW (KataStudio, E09-03). VideoQ `packages/trpc/src/inputs/index.ts` is undetermined in E09-01 (§9),
// so it is not copied. The aggregate input map for the one extracted context.
import { accountInputSchemas } from "./account";

export const inputSchemas = { ...accountInputSchemas };
