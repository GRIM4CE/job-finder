import { expect } from "@playwright/test";
import {
  makeLink,
  openSecondDevice,
  seedDeviceInvite,
  countDeviceInvites,
} from "./access-state.ts";
import { test } from "./database-state.ts";
import {
  expectNoSidewaysScroll,
  expectSignInScreen,
  forgetSession,
  LAPTOP,
  PHONE,
  startSignedIn,
} from "./screen-actions.ts";
import {
  APP_ORIGIN,
  HTTP_FORBIDDEN,
  HTTP_OK,
  OTHER_SITE_ORIGIN,
} from "./test-server.ts";

const CODE_HEADER = "X-Device-Code";
const DEAD_LINK_HEADING = "This link does not work";

test.describe("adding a device", () => {
  test("a link made in Settings lets a second device create its own passkey and sign in, and that passkey signs in again @smoke", async ({
    browser,
    page,
  }) => {
    await startSignedIn(page);
    const link = await makeLink(page);

    const second = await openSecondDevice(browser);
    await second.goto(link);
    await second.getByRole("button", { name: "Create a passkey" }).click();
    await second.waitForURL((url) => url.pathname === "/");
    await expect(second.getByRole("heading", { name: "Search" })).toBeVisible();

    await second.goto("/settings");
    await second.getByRole("button", { name: "Sign out" }).click();
    await second.waitForURL((url) => url.pathname === "/signin");
    await second
      .getByRole("button", { name: "Sign in with a passkey" })
      .click();
    await second.waitForURL((url) => url.pathname === "/");

    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Search" })).toBeVisible();
    await second.context().close();
  });

  test("a link works once", async ({ browser, page }) => {
    await startSignedIn(page);
    const link = `/add-device?code=${seedDeviceInvite()}`;
    const second = await openSecondDevice(browser);
    await second.goto(link);
    await second.getByRole("button", { name: "Create a passkey" }).click();
    await second.waitForURL((url) => url.pathname === "/");

    const third = await openSecondDevice(browser);
    await third.goto(link);

    await expect(
      third.getByRole("heading", { name: DEAD_LINK_HEADING }),
    ).toBeVisible();
    await expect(
      third.getByRole("button", { name: "Create a passkey" }),
    ).toHaveCount(0);
    await second.context().close();
    await third.context().close();
  });

  test("pressing Make a link without a session makes no link and ends on the sign-in screen @smoke", async ({
    page,
  }) => {
    await startSignedIn(page);
    await page.goto("/settings");
    const button = page.getByRole("button", { name: "Make a link" });
    await expect(button).toBeVisible();
    await forgetSession(page);

    await button.click();

    await expectSignInScreen(page);
    expect(countDeviceInvites()).toBe(0);
  });

  test("a link with a wrong or missing code shows that it does not work", async ({
    page,
  }) => {
    await page.goto("/add-device?code=wrong");
    await expect(
      page.getByRole("heading", { name: DEAD_LINK_HEADING }),
    ).toBeVisible();

    await page.goto("/add-device");
    await expect(
      page.getByRole("heading", { name: DEAD_LINK_HEADING }),
    ).toBeVisible();
  });
});

for (const viewport of [PHONE, LAPTOP]) {
  test(`the add-device screen shows its heading and button and does not scroll sideways at ${viewport.width} px wide`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto(`/add-device?code=${seedDeviceInvite()}`);

    await expect(
      page.getByRole("heading", { name: "Add this device" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Create a passkey" }),
    ).toBeVisible();
    await expectNoSidewaysScroll(page, viewport.width);
  });
}

test.describe("the add-device endpoints", () => {
  test("refuse a missing or wrong code, and an Origin of another site @smoke", async ({
    page,
    request,
  }) => {
    await startSignedIn(page);
    const code = seedDeviceInvite();

    for (const path of ["/add-device/options", "/add-device/verification"]) {
      const none = await request.post(path, {
        headers: { Origin: APP_ORIGIN },
      });
      expect(none.status()).toBe(HTTP_FORBIDDEN);
      const wrong = await request.post(path, {
        headers: { Origin: APP_ORIGIN, [CODE_HEADER]: "wrong" },
      });
      expect(wrong.status()).toBe(HTTP_FORBIDDEN);
      const foreign = await request.post(path, {
        headers: {
          Origin: OTHER_SITE_ORIGIN,
          [CODE_HEADER]: code,
        },
      });
      expect(foreign.status()).toBe(HTTP_FORBIDDEN);
    }
  });

  test("the options exclude the passkeys that already exist", async ({
    page,
    request,
  }) => {
    await startSignedIn(page);
    const link = await makeLink(page);
    const code = new URL(link).searchParams.get("code") ?? "";

    const response = await request.post("/add-device/options", {
      headers: { Origin: APP_ORIGIN, [CODE_HEADER]: code },
    });

    expect(response.status()).toBe(HTTP_OK);
    const options = (await response.json()) as {
      excludeCredentials: unknown[];
    };
    expect(options.excludeCredentials).toHaveLength(1);
  });
});
