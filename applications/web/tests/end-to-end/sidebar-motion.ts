import type { Page } from "@playwright/test";
import { LAPTOP, sidebar } from "./screen-actions.ts";

// Waits for every list in the sidebar to finish sliding.
export async function sidebarAtRest(page: Page): Promise<void> {
  await sidebar(page).evaluate(async (navigation) => {
    const sliding = navigation
      .getAnimations({ subtree: true })
      .filter((animation) => animation.playState === "running");
    await Promise.all(sliding.map((animation) => animation.finished));
  });
}

// A section's pages that are closing wait for the pointer to leave the
// sidebar. This moves it off and waits for the lists to finish sliding.
export async function leaveSidebar(page: Page): Promise<void> {
  await page.mouse.move(LAPTOP.width / 2, LAPTOP.height / 2);
  await sidebarAtRest(page);
}
