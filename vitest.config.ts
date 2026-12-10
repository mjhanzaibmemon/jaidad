import fs from "fs";
import path from "path";
import { defineConfig } from "vitest/config";

// Load DATABASE_URL from .env for local runs (CI passes it as a real env var).
function dotenv(): Record<string, string> {
  const file = path.resolve(__dirname, ".env");
  if (!fs.existsSync(file)) return {};
  const out: Record<string, string> = {};
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && m[1] === "DATABASE_URL") out[m[1]] = m[2].replace(/^"|"$/g, "");
  }
  return out;
}

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    env: { ...dotenv(), ...(process.env.DATABASE_URL ? { DATABASE_URL: process.env.DATABASE_URL } : {}), DEEPSEEK_API_KEY: "" },
    // database tests share one Postgres; run files one at a time
    fileParallelism: false,
    testTimeout: 30_000,
  },
});
