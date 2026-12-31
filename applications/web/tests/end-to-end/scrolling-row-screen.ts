import { expect, type Locator } from "@playwright/test";
import { boxOf } from "./screen-actions.ts";

// Waits, because a row moves to its picked chip once the page's scripts run.
export async function expectWholeInRow(
  link: Locator,
  row: Locator,
): Promise<void> {
  await expect
    .poll(async () => {
      const inner = await boxOf(link);
      const outer = await boxOf(row);
      return (
        inner.x >= outer.x && inner.x + inner.width <= outer.x + outer.width
      );
    })
    .toBe(true);
}
