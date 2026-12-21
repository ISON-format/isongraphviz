import { defineConfig } from "vitest/config";
// globalSetup: builds a missing or stale dist once before the test files run, and fails the run if the build fails (audit 40-od20 F-04)
export default defineConfig({ test: { include: ["test/**/*.test.ts"], globalSetup: ["test/global-setup.ts"] } });
