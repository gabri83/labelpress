// Browser tests for index.html. Run: npm install, npx playwright install chromium, npm test
const { defineConfig } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "tests",
  fullyParallel: true,
  reporter: process.env.CI ? "github" : "list",
  use: { browserName: "chromium", viewport: { width: 1100, height: 900 }, trace: "off" },
});
