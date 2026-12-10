// Negative fixture: module loaders other than `import` (review finding, E29-07). D-8 applies the same rules to
// the Studio management DB on local Node, where process.getBuiltinModule('node:sqlite') works.
declare const process: { getBuiltinModule(id: string): unknown };
declare function createRequire(url: string): (id: string) => unknown;
declare const module: { require(id: string): unknown };

export function loaders(name: string) {
  process.getBuiltinModule('node:sqlite'); // expect: db-policy/driver-import
  process.getBuiltinModule(name); // expect: db-policy/unresolved
  createRequire('file:///app/x.js')('better-sqlite3'); // expect: db-policy/driver-import
  module.require('sqlite3'); // expect: db-policy/driver-import
  const req = createRequire('file:///app/x.js'); // expect: db-policy/unresolved
  req('better-sqlite3');
  const gbm = process.getBuiltinModule; // expect: db-policy/unresolved
  void gbm;
  return Promise.resolve(process).then((p) => p.getBuiltinModule('node:sqlite')); // expect: db-policy/driver-import
}

// @ts-expect-error TS1202 (import assignment under ESNext): the checker must still see it
import sqlite = require('node:sqlite'); // expect: db-policy/driver-import
void sqlite;
