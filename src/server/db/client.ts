import "server-only";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "@/server/env";
import * as schema from "./schema";

declare global {
  var __lexvyraPool: Pool | undefined;
}

// Reuse the pool across dev hot reloads.
const pool =
  globalThis.__lexvyraPool ??
  new Pool({ connectionString: env.DATABASE_URL, max: 10, idleTimeoutMillis: 30_000 });
if (env.NODE_ENV !== "production") globalThis.__lexvyraPool = pool;

export const db = drizzle(pool, { schema });
export type DB = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
export { schema };
