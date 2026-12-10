// The smallest use-case of the starter: it shows an injected port (the clock) and an application failure.
import { validationFailure } from "../../../shared/application-errors";

export interface EchoDeps {
  readonly now: () => Date;
}

export interface Echo {
  readonly text: string;
  readonly length: number;
  readonly at: string;
}

export function echo(deps: EchoDeps, input: { readonly text: string }): Echo {
  if (input.text.trim() === "") throw validationFailure("Text must not be blank.", "BLANK_TEXT");
  return { text: input.text, length: [...input.text].length, at: deps.now().toISOString() };
}
