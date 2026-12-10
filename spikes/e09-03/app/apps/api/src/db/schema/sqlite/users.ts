// NEW (KataStudio, E09-03). Not copied from VideoQ: VideoQ's `users` table lives in
// `db/schema/sqlite/modern.ts`, which E09-01 classified as excluded (business columns: video quota,
// billing, LMS). This keeps only the Better Auth user fields and the one column the extracted
// account-credential context writes (`searchapi_api_key_encrypted`), with the same SQL column names.
import { sql } from "drizzle-orm";
import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { isoDate } from "./columns";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull().default(""),
  email: text("email").notNull(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  createdAt: isoDate("created_at").notNull().default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
  updatedAt: isoDate("updated_at").notNull().default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
  searchapiApiKeyEncrypted: text("searchapi_api_key_encrypted"),
}, (table) => [uniqueIndex("users_email_uidx").on(table.email)]);
