import { type Page, expect } from "@playwright/test";
import {
  enrollOnSetup,
  pathOf,
  sessionCookieValue,
  setUserVerified,
  startSecondDevice,
  isSessionRevoked,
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
  SERVER_URL,
  SESSION_COOKIE_NAME,
} from "./test-server.ts";

const SIGN_IN_BUTTON = "Sign in with a passkey";
const SIGNED_OUT_NOTICE =
  "You signed out. Your session on this device is gone.";
const FAILURE_MESSAGE = "Sign-in did not work. Try again.";

async function signOutFromSettings(page: Page): Promise<void> {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL((url) => url.pathname === "/signin");
}

test.describe("signing out", () => {
  test("ends on /signin with the notice and the sign-in button; reloading shows the screen without the notice @smoke", async ({
    page,
  }) => {
    await startSignedIn(page);
    await signOutFromSettings(page);

    await expect(page.getByText(SIGNED_OUT_NOTICE)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: SIGN_IN_BUTTON }),
    ).toBeVisible();
    await expect(page).toHaveURL(`${SERVER_URL}/signin`);

    await page.reload();
    await expect(
      page.getByRole("button", { name: SIGN_IN_BUTTON }),
    ).toBeVisible();
    await expect(page.getByText(SIGNED_OUT_NOTICE)).toHaveCount(0);
  });

  test("pressing Sign out without a session ends on the sign-in screen and revokes nothing @smoke", async ({
    page,
  }) => {
    await startSignedIn(page);
    const token = await sessionCookieValue(page);
    expect(token).toBeDefined();
    await page.goto("/settings");
    const button = page.getByRole("button", { name: "Sign out" });
    await expect(button).toBeVisible();
    await forgetSession(page);

    await button.click();

    await expectSignInScreen(page);
    expect(isSessionRevoked(token ?? "")).toBe(false);
  });

  test("leaves the browser without the session cookie, and / and /settings end on /signin", async ({
    page,
  }) => {
    await startSignedIn(page);
    expect(await sessionCookieValue(page)).toBeDefined();
    const signOutResponse = page.waitForResponse(
      (response) => response.request().method() === "POST",
    );

    await signOutFromSettings(page);

    const sessionCookieHeaders = (await (await signOutResponse).headersArray())
      .filter(({ name }) => name.toLowerCase() === "set-cookie")
      .map(({ value }) => value)
      .filter((value) => value.startsWith(`${SESSION_COOKIE_NAME}=`));
    expect(sessionCookieHeaders).toHaveLength(1);
    expect(sessionCookieHeaders[0]).toMatch(
      new RegExp(`^${SESSION_COOKIE_NAME}=;.*Max-Age=0`, "u"),
    );
    expect(await sessionCookieValue(page)).toBeUndefined();
    for (const path of ["/", "/settings"]) {
      await page.goto(path);
      expect(pathOf(page), path).toBe("/signin");
      expect(await sessionCookieValue(page)).toBeUndefined();
    }
  });

  test("a request to / that sends the old cookie value ends on /signin @smoke", async ({
    page,
  }) => {
    await startSignedIn(page);
    const oldValue = await sessionCookieValue(page);
    expect(oldValue).toBeDefined();

    await signOutFromSettings(page);
    const response = await page.request.get("/", {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=${oldValue ?? ""}` },
    });

    expect(new URL(response.url()).pathname).toBe("/signin");
    expect(await response.text()).toContain(SIGN_IN_BUTTON);
  });

  test("revokes only the current session: a session on another device stays signed in @smoke", async ({
    page,
    browser,
  }) => {
    await startSignedIn(page);
    const otherPage = await startSecondDevice(browser);

    await signOutFromSettings(page);

    await otherPage.goto("/settings");
    expect(pathOf(otherPage)).toBe("/settings");
    await otherPage.context().close();
  });
});

test.describe("signing in", () => {
  test("after signing out, pressing Sign in with a passkey ends on / showing Search @smoke", async ({
    page,
  }) => {
    await enrollOnSetup(page);
    await signOutFromSettings(page);

    await page.getByRole("button", { name: SIGN_IN_BUTTON }).click();
    await page.waitForURL((url) => url.pathname === "/");

    await expect(page.getByRole("heading", { name: "Search" })).toBeVisible();
    expect(await sessionCookieValue(page)).toBeDefined();
  });

  test("when user verification fails, /signin stays and shows the error, and / still goes to /signin @smoke", async ({
    page,
  }) => {
    const authenticator = await enrollOnSetup(page);
    await signOutFromSettings(page);
    await setUserVerified(authenticator, false);

    await page.getByRole("button", { name: SIGN_IN_BUTTON }).click();

    await expect(page.getByRole("main").getByRole("alert")).toHaveText(
      FAILURE_MESSAGE,
    );
    expect(pathOf(page)).toBe("/signin");
    await expect(
      page.getByRole("button", { name: SIGN_IN_BUTTON }),
    ).toBeEnabled();
    expect(await sessionCookieValue(page)).toBeUndefined();

    await page.goto("/");
    expect(pathOf(page)).toBe("/signin");
  });

  test("while signed in, opening /signin ends on /", async ({ page }) => {
    await startSignedIn(page);
    await page.goto("/signin");
    expect(pathOf(page)).toBe("/");
    await expect(page.getByRole("heading", { name: "Search" })).toBeVisible();
  });

  test("with no passkey, opening /signin ends on /setup", async ({ page }) => {
    await page.goto("/signin");
    expect(pathOf(page)).toBe("/setup");
  });

  for (const viewport of [PHONE, LAPTOP]) {
    test(`the sign-in screen has no reset wording or navigation, shows its two lines and does not scroll sideways at ${viewport.width} px wide${viewport.width === PHONE.width ? " @smoke" : ""}`, async ({
      page,
      browser,
    }) => {
      await startSignedIn(page);
      const freshContext = await browser.newContext({ viewport });
      const freshPage = await freshContext.newPage();
      await freshPage.goto("/signin");

      await expect(
        freshPage.getByRole("heading", { name: "Sign in" }),
      ).toBeVisible();
      await expect(freshPage.getByRole("main")).not.toContainText(/reset/i);
      await expect(
        freshPage.getByText(
          "Use your passkey. You stay signed in for 30 days from your last visit.",
        ),
      ).toBeVisible();
      await expect(
        freshPage.getByText(
          "New laptop or phone? Sign in here with the passkey on your other device; your browser offers a QR code for it. Then add a passkey for this device in Settings.",
        ),
      ).toBeVisible();
      await expect(freshPage.getByRole("navigation")).toHaveCount(0);
      await expectNoSidewaysScroll(freshPage, viewport.width);
      await freshContext.close();
    });
  }
});

test.describe("the sign-in endpoints", () => {
  test("the options endpoint returns 403 for an Origin header of another site @smoke", async ({
    request,
  }) => {
    const foreign = await request.post("/signin/options", {
      headers: { Origin: OTHER_SITE_ORIGIN },
    });
    expect(foreign.status()).toBe(HTTP_FORBIDDEN);

    const missing = await request.post("/signin/options");
    expect(missing.status()).toBe(HTTP_FORBIDDEN);

    const own = await request.post("/signin/options", {
      headers: { Origin: APP_ORIGIN },
    });
    expect(own.status()).toBe(HTTP_OK);
    expect(await own.json()).toMatchObject({
      rpId: new URL(APP_ORIGIN).hostname,
      userVerification: "required",
    });
    expect(await own.json()).not.toHaveProperty("allowCredentials.0");
  });

  test("the verification endpoint returns 403 for an Origin header of another site @smoke", async ({
    request,
  }) => {
    const response = await request.post("/signin/verification", {
      headers: { Origin: OTHER_SITE_ORIGIN },
      data: {},
    });
    expect(response.status()).toBe(HTTP_FORBIDDEN);
  });
});
