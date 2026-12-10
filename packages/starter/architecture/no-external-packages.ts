// Target of every package import made by shared/, domain/ and application/ under tsconfig.inner.json (its
// `paths` maps "*" here). Those layers import no package (ADR-041, architecture/rules.json): an import of
// drizzle-orm, hono, zod, `node:*` or any other package resolves to this file, its names are missing, and the
// line below fails the type check so even a side-effect import is reported.
// This file is only compiled when such an import exists. It is not part of the app.
export {};

const externalPackage: "shared, domain and application must not import packages (see the import that resolved here)" =
  "imported";
