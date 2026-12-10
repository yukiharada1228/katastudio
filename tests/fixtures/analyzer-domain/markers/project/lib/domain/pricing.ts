// E15-01 addition (AT02): an exported function in a `domain` directory outside packages/modules/<context>/domain/.
// It returns a Result, but it is listed as unclassified (`outside-layout`), never as a business operation.
import { ok, type Result } from '../../packages/shared/result.ts';

export function quote(partySize: number): Result<number, never> {
  return ok(partySize * 1000);
}
