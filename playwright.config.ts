import { defineConfig } from "@playwright/test";

/**
 * Root cause of the historic "intermittent" failures: tests in admin.spec.ts deliberately edit shared, global storefront content
 * (homepage headline, navigation, settings, products) while storefront/visual/a11y specs run in parallel and read that same content
 * (e.g. the home hero reading "QA UI HEADLINE" instead of the published title). It was test interference, not an application cache race
 * (tests/api/cache-freshness.test.ts proves the cache behaves under traffic). Fix: content-mutating specs run in their own project,
 * only after every read-only spec has finished.
 */
export default defineConfig({
  testDir: "tests/e2e",
  use: { baseURL: process.env.APP_URL ?? "http://localhost:3000" },
  reporter: "list",
  projects: [
    { name: "readonly", testIgnore: /(admin|hero-title)\.spec\.ts/ },
    { name: "content-mutations", testMatch: /admin\.spec\.ts/, dependencies: ["readonly"] },
    { name: "hero-title", testMatch: /hero-title\.spec\.ts/, dependencies: ["content-mutations"] },   // also edits the homepage: never alongside admin.spec
  ],
});
