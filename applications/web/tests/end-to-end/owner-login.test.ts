import { expect } from "@playwright/test";
import { pathOf } from "./access-state.ts";
import { test } from "./database-state.ts";
import { expectNoSidewaysScroll, LAPTOP, PHONE } from "./screen-actions.ts";
import {
  HTTP_FORBIDDEN,
  HTTP_OK,
  LOGIN_HEADER,
  OTHER_LOGIN,
  OWNER_LOGIN,
} from "./test-server.ts";

const BLOCKED_HEADING = "Not available to this login";
const SETUP_HEADING = "Set up this app";

// The config sends the owner's login with every request; the tests of the
// blocked page send another login, or none.
test.describe("with the owner's login header", () => {
  test("opening / ends on /setup with status 200 and shows the setup screen", async ({
    page,
  }) => {
    const response = await page.goto("/");
    expect(response?.status()).toBe(HTTP_OK);
    expect(pathOf(page)).toBe("/setup");
    await expect(
      page.getByRole("heading", { name: SETUP_HEADING }),
    ).toBeVisible();
    await expect(page.getByText(/^No passkey exists yet\./)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Create a passkey" }),
    ).toBeVisible();
  });

  for (const viewport of [PHONE, LAPTOP]) {
    test(`the setup screen is titled Job Finder, has no navigation and does not scroll sideways at ${viewport.width} px wide`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.goto("/setup");
      await expect(
        page.getByRole("heading", { name: SETUP_HEADING }),
      ).toBeVisible();
      await expect(
        page.getByText(
          "Your device will ask for Face ID, Touch ID or its screen lock. There is no password.",
        ),
      ).toBeVisible();
      await expect(page).toHaveTitle("Job Finder");
      await expect(page.getByRole("navigation")).toHaveCount(0);
      await expect(page.getByRole("banner")).toHaveCount(0);
      await expectNoSidewaysScroll(page, viewport.width);
    });
  }
});

test.describe("with no login header", () => {
  test.use({ extraHTTPHeaders: {} });

  for (const path of ["/", "/setup"]) {
    test(`opening ${path} returns 403 and shows the blocked page @smoke`, async ({
      page,
    }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(HTTP_FORBIDDEN);
      await expect(
        page.getByRole("heading", { name: BLOCKED_HEADING }),
      ).toBeVisible();
      await expect(page.getByText(SETUP_HEADING)).toHaveCount(0);
      expect(await page.content()).not.toContain(SETUP_HEADING);
    });
  }

  test("a path that does not exist returns 403, not 404 @smoke", async ({
    request,
  }) => {
    const response = await request.get("/no-such-page/at-all");
    expect(response.status()).toBe(HTTP_FORBIDDEN);
    expect(await response.text()).toContain(BLOCKED_HEADING);
  });

  test("a /_next/static/ file that the setup screen loads returns 403 @smoke", async ({
    browser,
    request,
  }) => {
    // This describe sends no login, so the owner's page names it itself.
    const ownerContext = await browser.newContext({
      extraHTTPHeaders: { [LOGIN_HEADER]: OWNER_LOGIN },
    });
    const ownerPage = await ownerContext.newPage();
    const loadedFiles: string[] = [];
    ownerPage.on("response", (response) => {
      const { pathname } = new URL(response.url());
      if (
        pathname.startsWith("/_next/static/") &&
        response.status() === HTTP_OK
      ) {
        loadedFiles.push(pathname);
      }
    });
    await ownerPage.goto("/setup", { waitUntil: "networkidle" });
    await ownerContext.close();

    expect(loadedFiles.length).toBeGreaterThan(0);
    for (const file of loadedFiles) {
      const response = await request.get(file);
      expect(response.status(), file).toBe(HTTP_FORBIDDEN);
      expect(await response.text()).toContain(BLOCKED_HEADING);
    }
  });

  test("the blocked page's HTML references no stylesheet, script, font or image", async ({
    request,
  }) => {
    const response = await request.get("/setup");
    expect(response.status()).toBe(HTTP_FORBIDDEN);
    expect(response.headers()["content-type"]).toContain("text/html");
    const html = await response.text();
    expect(html).toContain(BLOCKED_HEADING);
    expect(html).not.toMatch(
      /<link|<script|<img|<picture|<svg|<source|<iframe|<object|<embed/i,
    );
    expect(html).not.toMatch(/\bsrc\s*=|\bhref\s*=|\bsrcset\s*=/i);
    expect(html).not.toMatch(/url\(|@import|@font-face/i);
    expect(html).not.toContain("_next");
  });

  test("the blocked page makes the browser load nothing but the document", async ({
    page,
  }) => {
    const requestedPaths: string[] = [];
    page.on("request", (request) => {
      requestedPaths.push(new URL(request.url()).pathname);
    });
    await page.goto("/setup", { waitUntil: "networkidle" });
    expect(requestedPaths.filter((path) => path !== "/favicon.ico")).toEqual([
      "/setup",
    ]);
  });
});

test.describe("with a different login in the header", () => {
  test.use({ extraHTTPHeaders: { [LOGIN_HEADER]: OTHER_LOGIN } });

  test("opening /setup returns 403 and shows the blocked page @smoke", async ({
    page,
  }) => {
    const response = await page.goto("/setup");
    expect(response?.status()).toBe(HTTP_FORBIDDEN);
    await expect(
      page.getByRole("heading", { name: BLOCKED_HEADING }),
    ).toBeVisible();
    await expect(page.getByText(SETUP_HEADING)).toHaveCount(0);
    await expect(page.getByRole("navigation")).toHaveCount(0);
  });
});
