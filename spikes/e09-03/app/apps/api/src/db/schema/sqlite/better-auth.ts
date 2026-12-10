// SQLite / D1 schema. PostgreSQL history is maintained independently.
import { sqliteTable, text, index, foreignKey } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { isoDate } from "./columns";
import { users } from "./users";
/**
 * Better Auth always writes JS `Date` for `type: "date"` fields.
 * Official adapter schemas use Drizzle's default `mode: "date"` (not `"string"`).
 */
const baTimestamp = (name: string) => isoDate(name);
/** Better Auth session (cookie session). */
export const session = sqliteTable("session", {
    id: text("id").primaryKey(),
    expiresAt: baTimestamp("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: baTimestamp("created_at").notNull().default(sql `(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
    updatedAt: baTimestamp("updated_at").notNull().default(sql `(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id").notNull(),
    impersonatedBy: text("impersonated_by"),
}, (table) => [
    index("session_user_id_idx").on(table.userId),
    foreignKey({
        columns: [table.userId],
        foreignColumns: [users.id],
        name: "session_user_id_fkey",
    }).onDelete("cascade"),
]);
/** Better Auth account (credential password lives here). */
export const account = sqliteTable("account", {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    // Retain historical 1.7.0-1.7.2 values; newer Better Auth versions
    // identify accounts by providerId/accountId and no longer write issuer.
    issuer: text("issuer"),
    userId: text("user_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: baTimestamp("access_token_expires_at"),
    refreshTokenExpiresAt: baTimestamp("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: baTimestamp("created_at").notNull().default(sql `(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
    updatedAt: baTimestamp("updated_at").notNull().default(sql `(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
}, (table) => [
    index("account_user_id_idx").on(table.userId),
    index("account_provider_account_id_idx").on(table.providerId, table.accountId),
    foreignKey({
        columns: [table.userId],
        foreignColumns: [users.id],
        name: "account_user_id_fkey",
    }).onDelete("cascade"),
]);
/** Better Auth verification (email verify / password reset). */
export const verification = sqliteTable("verification", {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: baTimestamp("expires_at").notNull(),
    createdAt: baTimestamp("created_at").notNull().default(sql `(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
    updatedAt: baTimestamp("updated_at").notNull().default(sql `(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
});
