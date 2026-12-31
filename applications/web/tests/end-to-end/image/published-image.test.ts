import { execSync } from "node:child_process";
import { type APIRequestContext, expect, test } from "@playwright/test";
import { addVirtualAuthenticator, pathOf } from "../access-state.ts";
import { HTTP_FORBIDDEN, LOGIN_HEADER, OWNER_LOGIN } from "../test-server.ts";

// One fresh container and one empty data folder, so the steps run in order
// inside one test.

const SERVER_WAIT_MILLISECONDS = 180_000;
const SERVER_POLL_MILLISECONDS = 1000;
const SIGN_IN_BUTTON = "Sign in with a passkey";

function restartCommand(): string {
  const command = process.env.IMAGE_TEST_RESTART_COMMAND;
  if (command === undefined || command === "") {
    throw new Error(
      "IMAGE_TEST_RESTART_COMMAND is not set. Run the image test with `pnpm test:image`.",
    );
  }
  return command;
}

async function answeringStatus(request: APIRequestContext): Promise<number> {
  try {
    const response = await request.get("/", { maxRedirects: 0 });
    return response.status();
  } catch {
    return 0;
  }
}

async function waitForServer(request: APIRequestContext): Promise<void> {
  await expect
    .poll(() => answeringStatus(request), {
      timeout: SERVER_WAIT_MILLISECONDS,
      intervals: [SERVER_POLL_MILLISECONDS],
    })
    .toBeGreaterThan(0);
}

test("the published image blocks other logins, enrolls, signs out and in, and keeps the session across a restart", async ({
  browser,
  request,
}) => {
  await test.step("a request with no login header returns 403 and the blocked page", async () => {
    const anonymousContext = await browser.newContext();
    const anonymousPage = await anonymousContext.newPage();
    const response = await anonymousPage.goto("/");
    expect(response?.status()).toBe(HTTP_FORBIDDEN);
    await expect(
      anonymousPage.getByRole("heading", {
        name: "Not available to this login",
      }),
    ).toBeVisible();
    await anonymousContext.close();
  });

  const ownerContext = await browser.newContext({
    extraHTTPHeaders: { [LOGIN_HEADER]: OWNER_LOGIN },
  });
  const page = await ownerContext.newPage();
  await addVirtualAuthenticator(page, { isUserVerified: true });

  await test.step("with the owner's login, / ends on /setup, and Create a passkey ends on / showing Search", async () => {
    await page.goto("/");
    expect(pathOf(page)).toBe("/setup");
    await page.getByRole("button", { name: "Create a passkey" }).click();
    await page.waitForURL((url) => url.pathname === "/");
    await expect(page.getByRole("heading", { name: "Search" })).toBeVisible();
  });

  await test.step("signing out from Settings ends on /signin, and signing in with the passkey ends on / showing Search", async () => {
    await page.goto("/settings");
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.waitForURL((url) => url.pathname === "/signin");
    await page.getByRole("button", { name: SIGN_IN_BUTTON }).click();
    await page.waitForURL((url) => url.pathname === "/");
    await expect(page.getByRole("heading", { name: "Search" })).toBeVisible();
  });

  await test.step("after the web container restarts, / in the same browser still shows Search", async () => {
    execSync(restartCommand(), { stdio: "inherit" });
    await waitForServer(request);
    await page.goto("/");
    expect(pathOf(page)).toBe("/");
    await expect(page.getByRole("heading", { name: "Search" })).toBeVisible();
  });

  await ownerContext.close();
});
