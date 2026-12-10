#!/usr/bin/env node
// The `kata` executable (package.json "bin"; built to dist/bin.js). The public command name is `kata` (design §30);
// ADR-051 (proposed) may change how it is installed or invoked, not this entry point.
import { run } from './main.ts';

process.exitCode = await run(process.argv.slice(2), {
  cwd: process.cwd(),
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
});
