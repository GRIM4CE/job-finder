import { countPasskeys } from "@job-finder/database/passkey-queries";
import {
  type Browser,
  type Locator,
  type Page,
  expect,
} from "@playwright/test";
import { startSecondDevice } from "./access-state.ts";
import { seedModelSpend, test, withDatabase } from "./database-state.ts";
import {
  expectNoSidewaysScroll,
  expectSignInScreen,
  forgetSession,
  LAPTOP,
  PHONE,
  pressFromOrigin,
  startSignedIn,
} from "./screen-actions.ts";
import { seedConnectedGmail } from "./mail-state.ts";
import { OUTSIDE_REQUESTS, SESSION_COOKIE_NAME } from "./test-server.ts";

const ONLY_QUESTION = /^Remove the only passkey\?/;
const THIS_DEVICE_QUESTION = /^Remove the passkey for this device\?/;
const OTHER_QUESTION = /^Remove this passkey\?/;
const SESSION_LINE =
  /^Signed in on this device until [A-Z][a-z]{2} \d{1,2}, extended on each visit\.$/;

type PasskeyOwner = "this device" | "another device";

function passkeyRows(page: Page): Locator {
  return page.getByRole("region", { name: "Passkeys" }).getByRole("listitem");
}

// Only the row of this device's passkey holds the chip "This device".
function passkeyRow(page: Page, owner: PasskeyOwner): Locator {
  const chip = page.getByText("This device", { exact: true });
  return owner === "this device"
    ? passkeyRows(page).filter({ has: chip })
    : passkeyRows(page).filter({ hasNot: chip });
}

function removeButtonIn(page: Page, owner: PasskeyOwner): Locator {
  return passkeyRow(page, owner).getByRole("button", {
    name: "Remove",
    exact: true,
  });
}

async function confirmRemoval(page: Page, owner: PasskeyOwner): Promise<void> {
  await removeButtonIn(page, owner).click();
  await page.getByRole("button", { name: "Remove passkey" }).click();
}

async function startTwoDevices(browser: Browser, page: Page): Promise<Page> {
  await startSignedIn(page);
  const second = await startSecondDevice(browser);
  await page.goto("/settings");
  await expect(passkeyRows(page)).toHaveCount(2);
  return second;
}

test.describe("passkeys in Settings", () => {
  for (const viewport of [PHONE, LAPTOP]) {
    test(`shows the six sections in order, two passkeys with one marked This device, and the session line, and does not scroll sideways at ${viewport.width} px wide${viewport.width === PHONE.width ? " @smoke" : ""}`, async ({
      browser,
      page,
    }) => {
      await page.setViewportSize(viewport);
      seedConnectedGmail();
      seedModelSpend(1_500_000, 3);
      const second = await startTwoDevices(browser, page);
      await second.context().close();

      await expect(page.getByRole("heading", { level: 2 })).toHaveText([
        "Gmail",
        "Model spend",
        "Posting reader",
        "Weekly goal",
        "Passkeys",
        "Add a device",
        "Session",
      ]);
      await expect(passkeyRows(page)).toHaveCount(2);
      await expect(passkeyRow(page, "this device")).toHaveCount(1);
      await expect(passkeyRows(page).getByText(/^Added /)).toHaveCount(2);
      await expect(removeButtonIn(page, "this device")).toBeVisible();
      await expect(
        page.getByText("Signed in on this device until", { exact: false }),
      ).toHaveText(SESSION_LINE);
      await expectNoSidewaysScroll(page, viewport.width);
    });
  }

  test("lists a second device's passkey, and marks each device's own", async ({
    browser,
    page,
  }) => {
    const second = await startTwoDevices(browser, page);

    await expect(passkeyRow(page, "this device")).toHaveCount(1);
    await expect(passkeyRow(page, "another device")).toHaveCount(1);
    await expect(
      passkeyRows(page).getByText("This device", { exact: true }),
    ).toHaveCount(1);
    await second.goto("/settings");
    await expect(passkeyRows(second)).toHaveCount(2);
    await expect(passkeyRow(second, "this device")).toHaveCount(1);
    await expect(passkeyRow(second, "another device")).toHaveCount(1);
    await expect(
      passkeyRows(second).getByText("This device", { exact: true }),
    ).toHaveCount(1);
    await second.context().close();
  });

  test("asks before removing the only passkey, and Keep it keeps it", async ({
    page,
  }) => {
    await startSignedIn(page);
    await page.goto("/settings");

    await removeButtonIn(page, "this device").click();
    await expect(page.getByText(ONLY_QUESTION)).toBeVisible();
    const keep = page.getByRole("button", { name: "Keep it" });
    await expect(keep).toBeFocused();
    await expect(keep).toHaveAccessibleDescription(ONLY_QUESTION);
    await keep.click();

    await expect(page.getByText(ONLY_QUESTION)).toHaveCount(0);
    await expect(passkeyRows(page)).toHaveCount(1);
    await expect(removeButtonIn(page, "this device")).toBeFocused();
  });

  test("keeps one confirmation open, worded for the passkey it removes", async ({
    browser,
    page,
  }) => {
    const second = await startTwoDevices(browser, page);

    await removeButtonIn(page, "this device").click();
    await expect(page.getByText(THIS_DEVICE_QUESTION)).toBeVisible();
    await removeButtonIn(page, "another device").click();

    await expect(page.getByText(THIS_DEVICE_QUESTION)).toHaveCount(0);
    await expect(page.getByText(OTHER_QUESTION)).toBeVisible();
    await second.context().close();
  });

  test("removing the only passkey signs out and goes back to setup @smoke", async ({
    page,
  }) => {
    await startSignedIn(page);
    await page.goto("/settings");

    await confirmRemoval(page, "this device");

    await page.waitForURL((url) => url.pathname === "/setup");
    await expect(
      page.getByRole("button", { name: "Create a passkey" }),
    ).toBeVisible();
    const cookies = await page.context().cookies();
    expect(cookies.map((cookie) => cookie.name)).not.toContain(
      SESSION_COOKIE_NAME,
    );
  });

  test("removing another device's passkey signs that device out", async ({
    browser,
    page,
  }) => {
    const second = await startTwoDevices(browser, page);

    await confirmRemoval(page, "another device");

    await expect(passkeyRows(page)).toHaveCount(1);
    await expect(passkeyRow(page, "this device")).toHaveCount(1);
    await expect(
      page.getByRole("button", { name: "Remove passkey" }),
    ).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe("/settings");
    await second.goto("/");
    await second.waitForURL((url) => url.pathname === "/signin");
    await second.context().close();
  });

  test("removing this device's passkey signs out here and not elsewhere", async ({
    browser,
    page,
  }) => {
    const second = await startTwoDevices(browser, page);

    await confirmRemoval(page, "this device");

    await page.waitForURL((url) => url.pathname === "/signin");
    await expect(
      page.getByRole("button", { name: "Sign in with a passkey" }),
    ).toBeVisible();
    await expect(page.getByText("You signed out")).toHaveCount(0);
    await page.goto("/");
    await page.waitForURL((url) => url.pathname === "/signin");
    await second.goto("/settings");
    await expect(passkeyRows(second)).toHaveCount(1);
    await expect(passkeyRow(second, "this device")).toHaveCount(1);
    await second.context().close();
  });
});

test.describe("the remove action", () => {
  for (const [name, origin, status] of OUTSIDE_REQUESTS) {
    test(`leaves the passkey for a request with ${name} @smoke`, async ({
      page,
    }) => {
      await startSignedIn(page);
      await page.goto("/settings");

      const answered = await pressFromOrigin(page, origin, () =>
        confirmRemoval(page, "this device"),
      );

      expect(answered).toBe(status);
      await page.goto("/settings");
      await expect(passkeyRows(page)).toHaveCount(1);
    });
  }

  test("without a session removes nothing and ends on the sign-in screen @smoke", async ({
    page,
  }) => {
    await startSignedIn(page);
    await page.goto("/settings");
    await removeButtonIn(page, "this device").click();
    const confirm = page.getByRole("button", { name: "Remove passkey" });
    await expect(confirm).toBeVisible();
    await forgetSession(page);

    await confirm.click();

    await expectSignInScreen(page);
    expect(withDatabase(countPasskeys)).toBe(1);
  });
});
