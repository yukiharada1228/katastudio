import { z } from 'zod';
import { textValueFailure } from '../../shared/text-value';
/** Do not trim free text: description/transcript whitespace has meaning. */
export const textValueSchema = z.string().refine(value => textValueFailure(value) === null, 'Text must not contain NUL characters.');
