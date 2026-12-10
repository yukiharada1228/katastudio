// The core template this kata CLI ships with (E32-06). `CORE_TEMPLATE_SHA256` pins the exact bytes of
// core/core-template.json. Regenerate the snapshot from packages/starter and re-pin it with
// `npm run pin:core -w @katastudio/cli` after changing the starter (test/core-template.test.ts checks both).
// There is deliberately no option, environment variable or URL that points kata init at another template.
import { fileURLToPath } from 'node:url';
import { CORE_TEMPLATE_FILE, type CoreTemplateRef } from './template.ts';

export const CORE_TEMPLATE_SHA256 = '848e94418ab48885572a7987de768a47132636b30de0b56f43ac688314b90941';

/** packages/cli/core/core-template.json, from both src/core/ and dist/core/. */
export const CORE_TEMPLATE_PATH = fileURLToPath(new URL(`../../core/${CORE_TEMPLATE_FILE}`, import.meta.url));

export const BUNDLED_CORE_TEMPLATE: CoreTemplateRef = { file: CORE_TEMPLATE_PATH, sha256: CORE_TEMPLATE_SHA256 };
