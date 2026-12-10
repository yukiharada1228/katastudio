// Zod input/output of the system module's procedures (the contract the web client is typed against).
import { z } from "zod";
import { textValueSchema } from "../../platform/validation/text-value";

export const ECHO_MAX_CHARS = 200;

export const echoInput = z.object({
  text: textValueSchema.min(1, "Text is required.").max(ECHO_MAX_CHARS, `Text must be at most ${ECHO_MAX_CHARS} characters.`),
});

export const echoOutput = z.object({
  text: z.string(),
  length: z.number().int().nonnegative(),
  at: z.iso.datetime(),
});
