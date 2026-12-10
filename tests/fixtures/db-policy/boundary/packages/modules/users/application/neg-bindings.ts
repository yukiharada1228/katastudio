// Negative: the Application depends on the bindings of the API entry (the DB binding). expect: arch/dep/application-ports binding-file
import type { Bindings } from '../../../../apps/api/src/bindings.ts';

export type Env = Bindings;
