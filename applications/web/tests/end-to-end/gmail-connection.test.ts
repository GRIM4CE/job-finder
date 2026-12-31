import {
  FAKE_GMAIL_ADDRESS,
  FAKE_REFRESH_TOKEN,
} from "@job-finder/gmail-client/fake-gmail-client";
import { type Page, expect } from "@playwright/test";
import { countOauthStates } from "./access-state.ts";
import { test } from "./database-state.ts";
import { seedConnectedGmail } from "./mail-state.ts";
import {
  expectSignInScreen,
  forgetSession,
  pressFromOrigin,
  settingsRow,
  startSignedIn,
} from "./screen-actions.ts";
import {
  HTTP_OK,
  HTTP_SERVER_ERROR,
  OTHER_SITE_ORIGIN,
  SERVER_URL,
} from "./test-server.ts";

const CALLBACK = `${SERVER_URL}/oauth/google/callback`;
const UNSTORED_STATE_ADDRESS = `${CALLBACK}?code=fake-code&state=not-a-stored-state`;
const OTHER_SITE_ADDRESS = "https://other-site.example.test";
const FAILURE_TEXT = "Gmail was not connected. Try again.";

async function expectNotConnected(page: Page): Promise<void> {
  await page.goto("/settings");
  await expect(
    page.getByRole("button", { name: "Connect Gmail" }),
  ).toBeVisible();
  await expect(page.getByText("Connected, read-only")).toHaveCount(0);
}

async function expectFailureOnSettings(page: Page): Promise<void> {
  await page.waitForURL((url) => url.pathname === "/settings");
  await expect(page).toHaveURL(`${SERVER_URL}/settings?gmail=failed`);
  await expect(page.getByText(FAILURE_TEXT)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Connect Gmail" }),
  ).toBeVisible();
}

test.describe("connecting Gmail", () => {
  test("pressing Connect Gmail ends on Settings with the account connected @smoke", async ({
    page,
  }) => {
    await startSignedIn(page);
    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "Gmail" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Connect Gmail" }),
    ).toBeVisible();
    await expect(
      page.getByText("Test mode: using the fake Gmail client."),
    ).toBeVisible();
    await page.getByRole("button", { name: "Connect Gmail" }).click();

    await page.waitForURL((url) => url.pathname === "/settings");
    await expect(page.getByText("Connected, read-only")).toBeVisible();
    await expect(page.getByText(FAKE_GMAIL_ADDRESS)).toBeVisible();
    await expect(settingsRow(page, "Label read")).toContainText("Job alerts");
    await expect(
      page.getByRole("button", { name: "Connect Gmail" }),
    ).toHaveCount(0);
    expect(countOauthStates()).toBe(0);
  });

  test("the page's HTML never holds the refresh token @smoke", async ({
    page,
  }) => {
    await startSignedIn(page);
    seedConnectedGmail();
    await page.goto("/settings");
    await expect(page.getByText("Connected, read-only")).toBeVisible();

    expect(await page.content()).not.toContain(FAKE_REFRESH_TOKEN);
    const response = await page.request.get("/settings");
    expect(await response.text()).not.toContain(FAKE_REFRESH_TOKEN);
  });

  test("an error from Google ends on Settings with the failure message", async ({
    page,
  }) => {
    await startSignedIn(page);
    await page.goto(`${CALLBACK}?error=access_denied&state=anything`);

    await expectFailureOnSettings(page);
  });

  test("a state that was never stored ends on Settings with the failure message @smoke", async ({
    page,
  }) => {
    await startSignedIn(page);
    await page.goto(UNSTORED_STATE_ADDRESS);

    await expectFailureOnSettings(page);
    await expect(page.getByText("Connected, read-only")).toHaveCount(0);
  });

  test("without a session, the callback ends on the sign-in screen @smoke", async ({
    browser,
    page,
  }) => {
    await startSignedIn(page);
    const context = await browser.newContext();
    const signedOutPage = await context.newPage();
    await signedOutPage.goto(`${CALLBACK}?code=fake-code&state=anything`);

    await signedOutPage.waitForURL((url) => url.pathname === "/signin");
    await context.close();
  });

  test("a link on another site reaches the callback with the session", async ({
    page,
  }) => {
    await startSignedIn(page);
    await page.route(`${OTHER_SITE_ADDRESS}/**`, (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<a href="${UNSTORED_STATE_ADDRESS}">Go to Job Finder</a>`,
      }),
    );
    await page.goto(`${OTHER_SITE_ADDRESS}/`);
    await page.getByRole("link", { name: "Go to Job Finder" }).click();

    await expectFailureOnSettings(page);
  });

  test("the callback's first answer is an empty page that refreshes to returned=1", async ({
    page,
  }) => {
    await startSignedIn(page);
    const response = await page.request.get(
      `${CALLBACK}?code=fake-code&state=anything`,
      { maxRedirects: 0 },
    );

    expect(response.status()).toBe(HTTP_OK);
    expect(await response.text()).toBe("");
    expect(response.headers().refresh).toMatch(/&returned=1$/);
    await expectNotConnected(page);
  });
});

test.describe("the connectGmail action", () => {
  test("is refused, and changes nothing, with another site's Origin @smoke", async ({
    page,
  }) => {
    await startSignedIn(page);
    await page.goto("/settings");

    const answered = await pressFromOrigin(page, OTHER_SITE_ORIGIN, () =>
      page.getByRole("button", { name: "Connect Gmail" }).click(),
    );

    expect(answered).toBe(HTTP_SERVER_ERROR);
    expect(countOauthStates()).toBe(0);
    await expectNotConnected(page);
  });

  test("does nothing without an Origin header @smoke", async ({ page }) => {
    await startSignedIn(page);
    await page.goto("/settings");

    const answered = await pressFromOrigin(page, undefined, () =>
      page.getByRole("button", { name: "Connect Gmail" }).click(),
    );

    expect(answered).toBe(HTTP_OK);
    expect(countOauthStates()).toBe(0);
    await expectNotConnected(page);
  });

  test("without a session stores nothing and ends on the sign-in screen @smoke", async ({
    page,
  }) => {
    await startSignedIn(page);
    await page.goto("/settings");
    const button = page.getByRole("button", { name: "Connect Gmail" });
    await expect(button).toBeVisible();
    await forgetSession(page);

    await button.click();

    await expectSignInScreen(page);
    expect(countOauthStates()).toBe(0);
  });
});
