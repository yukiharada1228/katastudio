export interface Db {
  query(sql: string): string[];
}

export const query = (sql: string): string[] => [sql];
export const db: Db = { query };
