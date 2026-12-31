import { spawnSync } from "node:child_process";
import path from "node:path";
import { expect } from "@playwright/test";
import { enrollOnSetup, pathOf } from "./access-state.ts";
import { test } from "./database-state.ts";
import { LAPTOP } from "./screen-actions.ts";
import { TEST_DATABASE_PATH } from "./test-server.ts";

const RESET_COMMAND = path.join(
  import.meta.dirname,
  "..",
  "..",
  "..",
  "worker",
  "reset-sign-in.ts",
);

test.use({ viewport: LAPTOP });

test("after the reset command, the same browser is sent to /setup and creates a passkey again @smoke", async ({
  page,
}) => {
  await enrollOnSetup(page);

  const reset = spawnSync(process.execPath, [RESET_COMMAND], {
    env: { ...process.env, DATABASE_PATH: TEST_DATABASE_PATH },
    encoding: "utf8",
  });
  expect(reset.status, reset.stderr).toBe(0);

  await page.goto("/");
  expect(pathOf(page)).toBe("/setup");
  const createButton = page.getByRole("button", { name: "Create a passkey" });
  await expect(createButton).toBeVisible();
  await createButton.click();
  await page.waitForURL((url) => url.pathname === "/");
});
