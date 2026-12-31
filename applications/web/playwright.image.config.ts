import { defineConfig, devices } from "@playwright/test";

const BASE_URL = process.env.IMAGE_TEST_BASE_URL;
if (BASE_URL === undefined || BASE_URL === "") {
  throw new Error(
    "IMAGE_TEST_BASE_URL is not set. Run the image test with `pnpm test:image`.",
  );
}

// The image runs under emulation on a machine that is not linux/amd64, so
// each step gets more time than the standalone run needs.
const TEST_TIMEOUT_MILLISECONDS = 180_000;
const EXPECT_TIMEOUT_MILLISECONDS = 30_000;

export default defineConfig({
  testDir: "tests/end-to-end/image",
  forbidOnly: Boolean(process.env.CI),
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: "list",
  timeout: TEST_TIMEOUT_MILLISECONDS,
  expect: { timeout: EXPECT_TIMEOUT_MILLISECONDS },
  use: { baseURL: BASE_URL },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
