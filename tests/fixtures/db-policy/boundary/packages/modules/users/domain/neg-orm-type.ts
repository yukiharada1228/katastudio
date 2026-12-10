// Negative: the Domain imports a drizzle-orm type. expect: arch/ext/allowed-packages orm-package
import type { SQL } from 'drizzle-orm';

export type Condition = SQL;
