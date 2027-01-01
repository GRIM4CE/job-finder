import { expect } from "@playwright/test";
import { test } from "./database-state.ts";

test("opening an address outside this machine fails as a name that is not found @smoke", async ({
  page,
}) => {
  await expect(page.goto("https://example.com/")).rejects.toThrow(
    "ERR_NAME_NOT_RESOLVED",
  );
});
