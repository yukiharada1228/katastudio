// Architecture analysis (E16-01): (1) import edge extraction, (2) module x layer classification and rule evaluation.
export * from './types.ts';
export { extractImports, packageNameOf, compareEdges, type ExtractOptions } from './extract.ts';
export { evaluateArchitecture, compareDiagnostics, NOT_EVALUATED_RULES, type EvaluateOptions } from './evaluate.ts';
export { toImportGraph, languageOf, ANALYZER_NAME, ANALYZER_VERSION } from './graph.ts';
export { checkArchitecture, readRules, DEFAULT_RULES_PATH, type CheckOptions, type CheckResult } from './check.ts';
export { ProjectConfigError, ENGINE_VERSION } from './engine.ts';
