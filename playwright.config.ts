import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3101);
/** Each port gets its own database, so spec files can run side by side. */
const DATABASE = PORT === 3101 ? "clearpath_test" : `clearpath_test_${PORT}`;
const deployed = process.env.E2E_BASE_URL;

/** Runs a production build against its own database, so it never touches your local demo data. Claude is off, so results repeat. */
export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  timeout: 45_000,
  use: { ...devices["Desktop Chrome"], baseURL: deployed ?? `http://localhost:${PORT}`, trace: "retain-on-failure" },
  webServer: deployed
    ? undefined
    : {
        command: `(docker exec clearpath-db createdb -U clearpath ${DATABASE} || true) && npm run db:setup && npm run start -- -p ${PORT}`,
        url: `http://localhost:${PORT}`,
        timeout: 90_000,
        env: {
          DATABASE_URL: `postgres://clearpath:clearpath@127.0.0.1:54329/${DATABASE}`,
          DATABASE_PASSWORD: "",
          ANTHROPIC_API_KEY: "",
          SUPABASE_URL: "",
          SUPABASE_SERVICE_ROLE_KEY: "",
          CRON_SECRET: "test-secret",
        },
      },
});
