import { insertPasskey } from "@job-finder/database/passkey-queries";
import { findSessionByTokenHash } from "@job-finder/database/session-queries";
import { createDeviceInvite } from "@job-finder/sign-in/device-invite";
import { createSession } from "@job-finder/sign-in/session";
import { hashToken } from "@job-finder/sign-in/token-hash";
import {
  type Browser,
  type BrowserContext,
  type CDPSession,
  type Page,
  expect,
} from "@playwright/test";
import { withDatabase } from "./database-state.ts";
import { APP_ORIGIN, SERVER_URL, SESSION_COOKIE_NAME } from "./test-server.ts";

export type VirtualAuthenticator = {
  readonly cdpSession: CDPSession;
  readonly authenticatorId: string;
};

// A platform authenticator with resident keys, which answers the prompt without
// a person.
export async function addVirtualAuthenticator(
  page: Page,
  { isUserVerified }: { isUserVerified: boolean },
): Promise<VirtualAuthenticator> {
  const cdpSession = await page.context().newCDPSession(page);
  await cdpSession.send("WebAuthn.enable");
  const { authenticatorId } = await cdpSession.send(
    "WebAuthn.addVirtualAuthenticator",
    {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified,
        automaticPresenceSimulation: true,
      },
    },
  );
  return { cdpSession, authenticatorId };
}

export async function setUserVerified(
  { cdpSession, authenticatorId }: VirtualAuthenticator,
  isUserVerified: boolean,
): Promise<void> {
  await cdpSession.send("WebAuthn.setUserVerified", {
    authenticatorId,
    isUserVerified,
  });
}

export async function enrollOnSetup(page: Page): Promise<VirtualAuthenticator> {
  const authenticator = await addVirtualAuthenticator(page, {
    isUserVerified: true,
  });
  await page.goto("/setup");
  await page.getByRole("button", { name: "Create a passkey" }).click();
  await page.waitForURL((url) => url.pathname === "/");
  return authenticator;
}

export function pathOf(page: Page): string {
  return new URL(page.url()).pathname;
}

export async function sessionCookieValue(
  page: Page,
): Promise<string | undefined> {
  const cookies = await page.context().cookies();
  return cookies.find((cookie) => cookie.name === SESSION_COOKIE_NAME)?.value;
}

// Close it with `context().close()`.
export async function openSecondDevice(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await addVirtualAuthenticator(page, { isUserVerified: true });
  return page;
}

export async function makeLink(page: Page): Promise<string> {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Make a link" }).click();
  const link = page.getByText(`${APP_ORIGIN}/add-device?code=`);
  await expect(link).toBeVisible();
  return (await link.innerText()).trim();
}

// The cookie is set for an https address: Chromium refuses a __Host- cookie for
// an http one, and cookies ignore the port.
export async function addSessionCookie(
  context: BrowserContext,
  token: string,
): Promise<void> {
  await context.addCookies([
    {
      name: SESSION_COOKIE_NAME,
      value: token,
      url: SERVER_URL.replace("http:", "https:"),
      httpOnly: true,
      secure: true,
      sameSite: "Strict",
    },
  ]);
}

// Returns the code, which the link carries as /add-device?code=<code>.
export function seedDeviceInvite(): string {
  return withDatabase((database) => createDeviceInvite(database));
}

// A second passkey with its own session, as a device added with a link has. It
// has no authenticator behind it. Close it with `context().close()`.
export async function startSecondDevice(browser: Browser): Promise<Page> {
  const { token } = withDatabase((database) => {
    const passkey = insertPasskey(database, {
      credentialId: "second-made-up-credential",
      publicKey: new Uint8Array([4, 5, 6]),
      signCount: 0,
      transports: ["internal"],
      name: "Second made-up passkey",
      createdAt: new Date().toISOString(),
    });
    return createSession(database, passkey.id);
  });
  const context = await browser.newContext();
  await addSessionCookie(context, token);
  return context.newPage();
}

export function isSessionRevoked(token: string): boolean {
  const session = withDatabase((database) =>
    findSessionByTokenHash(database, hashToken(token)),
  );
  if (session === undefined) {
    throw new Error("No session has that token.");
  }
  return session.revoked_at !== null;
}

function countRows(table: "oauth_state" | "device_invite"): number {
  return withDatabase((database) => {
    const row = database
      .prepare(`SELECT count(*) AS row_count FROM ${table}`)
      .get() as { row_count: number };
    return row.row_count;
  });
}

export function countOauthStates(): number {
  return countRows("oauth_state");
}

export function countDeviceInvites(): number {
  return countRows("device_invite");
}
