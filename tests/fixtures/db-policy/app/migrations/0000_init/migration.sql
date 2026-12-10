-- Generated migration SQL is out of the db policy's scope (ADR-019 D-1): it is not TypeScript and is never linted.
CREATE TABLE users (id text PRIMARY KEY NOT NULL, email text NOT NULL);
DROP TABLE IF EXISTS legacy;
