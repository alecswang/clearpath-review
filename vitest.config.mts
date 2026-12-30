import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["src/**/*.test.ts"], environment: "node" },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      "@rulebook": path.resolve(__dirname, "rulebook"),
      "server-only": path.resolve(__dirname, "node_modules/server-only/empty.js"),
    },
  },
});
