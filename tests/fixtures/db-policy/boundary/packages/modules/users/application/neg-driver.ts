// Negative: the Application names a database driver type. expect: arch/ext/allowed-packages orm-package
import type { DatabaseSync } from 'node:sqlite';

export type Handle = DatabaseSync;
