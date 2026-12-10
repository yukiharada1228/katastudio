// The error of a missing D1 binding (E09-05). The composition root throws it when it builds the platform, so a
// missing `d1_databases` entry in wrangler.jsonc fails by name instead of as an opaque failure of the first query.
// The composition root checks the binding's presence itself: the binding value may only be passed to drizzle()
// (ADR-019 D-2 (a)), so there is no helper that takes it.

/** The API logs the error's name, not its message (platform/http/error-handler.ts), so the name says what is wrong. */
export class MissingD1BindingError extends Error {
  override readonly name = "MissingD1BindingError";
  readonly binding: string;
  constructor(binding: string) {
    super(`The D1 binding "${binding}" is not configured. Add it to d1_databases in wrangler.jsonc.`);
    this.binding = binding;
  }
}
