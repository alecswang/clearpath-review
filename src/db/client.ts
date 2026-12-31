import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const LOCAL_URL = "postgres://clearpath:clearpath@127.0.0.1:54329/clearpath";

function databaseUrl(): string {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  if (process.env.VERCEL) throw new Error("DATABASE_URL is not set.");
  return LOCAL_URL;
}

export function openConnection(max: number) {
  // Supabase's transaction pooler doesn't support prepared statements.
  // It also stalls when a connection is sent several queries at once, so each one waits for the last.
  // The password can be kept apart from the address, so special characters need no escaping.
  const password = process.env.DATABASE_URL ? process.env.DATABASE_PASSWORD : undefined;
  return postgres(databaseUrl(), {
    prepare: false,
    max_pipeline: 1,
    max,
    idle_timeout: 20,
    onnotice: () => {},
    ...(password ? { password } : {}),
  });
}

function connect() {
  return drizzle(openConnection(5), { schema });
}

const cached = globalThis as unknown as { clearpathDb?: ReturnType<typeof connect> };

export const db = (cached.clearpathDb ??= connect());
type Database = typeof db;
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
