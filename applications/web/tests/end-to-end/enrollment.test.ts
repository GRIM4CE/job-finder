import { expect } from "@playwright/test";
import {
  addVirtualAuthenticator,
  enrollOnSetup,
  pathOf,
} from "./access-state.ts";
import { test } from "./database-state.ts";
import { startSignedIn } from "./screen-actions.ts";
import {
  APP_ORIGIN,
  HTTP_FORBIDDEN,
  HTTP_OK,
  OTHER_SITE_ORIGIN,
  SESSION_COOKIE_NAME,
} from "./test-server.ts";

const CREATE_BUTTON = "Create a passkey";
const FAILURE_MESSAGE = "The passkey was not created. Try again.";
const THIRTY_DAYS_IN_SECONDS = 2_592_000;

test.describe("with no passkey", () => {
  test("pressing Create a passkey ends on /, which shows Search and No postings yet, with a session cookie that is HttpOnly, Secure and SameSite Strict @smoke", async ({
    page,
    context,
  }) => {
    await enrollOnSetup(page);
    await expect(page.getByRole("heading", { name: "Search" })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "No postings yet" }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Postings appear here after Gmail is connected and an alert email arrives.",
      ),
    ).toBeVisible();
    const cookie = (await context.cookies()).find(
      (candidate) => candidate.name === SESSION_COOKIE_NAME,
    );
    expect(cookie).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: "Strict",
      path: "/",
    });
  });

  test("when user verification fails, /setup stays and shows the error, and / still goes to /setup", async ({
    page,
  }) => {
    await addVirtualAuthenticator(page, { isUserVerified: false });
    await page.goto("/setup");
    await page.getByRole("button", { name: CREATE_BUTTON }).click();

    await expect(page.getByRole("main").getByRole("alert")).toHaveText(
      FAILURE_MESSAGE,
    );
    expect(pathOf(page)).toBe("/setup");
    await expect(
      page.getByRole("button", { name: CREATE_BUTTON }),
    ).toBeEnabled();

    await page.goto("/");
    expect(pathOf(page)).toBe("/setup");
  });

  test("the enrollment options endpoint returns 403 for an Origin header of another site @smoke", async ({
    request,
  }) => {
    const foreign = await request.post("/enrollment/options", {
      headers: { Origin: OTHER_SITE_ORIGIN },
    });
    expect(foreign.status()).toBe(HTTP_FORBIDDEN);

    const missing = await request.post("/enrollment/options");
    expect(missing.status()).toBe(HTTP_FORBIDDEN);

    const own = await request.post("/enrollment/options", {
      headers: { Origin: APP_ORIGIN },
    });
    expect(own.status()).toBe(HTTP_OK);
  });

  test("the enrollment verification endpoint returns 403 for an Origin header of another site @smoke", async ({
    request,
  }) => {
    const response = await request.post("/enrollment/verification", {
      headers: { Origin: OTHER_SITE_ORIGIN },
      data: {},
    });
    expect(response.status()).toBe(HTTP_FORBIDDEN);
  });
});

test.describe("after enrolling", () => {
  test("each page request sets the cookie again with a fresh Max-Age", async ({
    page,
  }) => {
    await startSignedIn(page);
    const response = await page.goto("/");
    const setCookie = (await response?.headerValue("set-cookie")) ?? "";
    expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(setCookie).toContain(`Max-Age=${THIRTY_DAYS_IN_SECONDS}`);
  });

  test("opening /setup in the same browser ends on /", async ({ page }) => {
    await startSignedIn(page);
    await page.goto("/setup");
    expect(pathOf(page)).toBe("/");
    await expect(page.getByRole("heading", { name: "Search" })).toBeVisible();
  });

  for (const path of ["/", "/setup"]) {
    test(`a new browser context with no cookie that opens ${path} ends on /signin @smoke`, async ({
      page,
      browser,
    }) => {
      await startSignedIn(page);
      const freshContext = await browser.newContext();
      const freshPage = await freshContext.newPage();
      await freshPage.goto(path);

      expect(pathOf(freshPage)).toBe("/signin");
      await expect(
        freshPage.getByRole("heading", { name: "Sign in" }),
      ).toBeVisible();
      await expect(
        freshPage.getByRole("button", { name: "Sign in with a passkey" }),
      ).toBeVisible();
      await freshContext.close();
    });
  }

  test("the enrollment options endpoint returns 403 @smoke", async ({
    page,
    request,
  }) => {
    await startSignedIn(page);
    const response = await request.post("/enrollment/options", {
      headers: { Origin: APP_ORIGIN },
    });
    expect(response.status()).toBe(HTTP_FORBIDDEN);
  });
});
