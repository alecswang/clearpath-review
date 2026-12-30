import "@/lib/load-env";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { openConnection } from "./client";

const client = openConnection(1);
await migrate(drizzle(client), { migrationsFolder: "src/db/migrations" });
await client.end();
console.log("Database is up to date.");
process.exit(0);
