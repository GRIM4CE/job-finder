import { afterEach, describe, expect, test, vi } from "vitest";
import { AccessRevokedError } from "../gmail-client.ts";
import {
  buildConsentAddress,
  createRealGmailClient,
} from "../real-gmail-client.ts";
import {
  addressOf,
  BAD_REQUEST,
  callsTo,
  DEFAULT_ANSWERS,
  formFields,
  jsonAnswer,
  LABEL_NAME,
  MESSAGE_TEXT,
  MILLISECONDS,
  OK,
  SERVER_ERROR,
  serve,
  UNAUTHORIZED,
} from "./google-stub.ts";

const SITE_ORIGIN = "https://job-finder.example.test";
const ENVIRONMENT = {
  GOOGLE_CLIENT_ID: "a-client-id",
  GOOGLE_CLIENT_SECRET: "a-client-secret",
  APP_ORIGIN: SITE_ORIGIN,
};
const REFRESH_TOKEN = "a-refresh-token";
const MILLISECONDS_BEFORE_REUSE_ENDS = 3_500_000;
const MILLISECONDS_AFTER_REUSE_ENDS = 3_550_000;
const PAGE_LIMIT = 100;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function realClient(
  environment: Record<string, string | undefined> = ENVIRONMENT,
) {
  return createRealGmailClient(environment);
}

describe("the real client's consent address", () => {
  test("holds the read-only scope, offline access, the consent prompt, the state and the redirect address", () => {
    const address = new URL(
      buildConsentAddress({
        clientId: "a-client-id",
        redirectAddress: `${SITE_ORIGIN}/oauth/google/callback`,
        state: "a-state",
      }),
    );

    expect(`${address.origin}${address.pathname}`).toBe(
      "https://accounts.google.com/o/oauth2/v2/auth",
    );
    expect(Object.fromEntries(address.searchParams)).toEqual({
      client_id: "a-client-id",
      redirect_uri: `${SITE_ORIGIN}/oauth/google/callback`,
      response_type: "code",
      scope: "https://www.googleapis.com/auth/gmail.readonly",
      access_type: "offline",
      prompt: "consent",
      state: "a-state",
    });
  });

  test("is built from the client id and APP_ORIGIN in the environment", () => {
    const address = new URL(realClient().consentAddress("a-state"));

    expect(address.searchParams.get("client_id")).toBe("a-client-id");
    expect(address.searchParams.get("redirect_uri")).toBe(
      `${SITE_ORIGIN}/oauth/google/callback`,
    );
  });
});

describe("the real client's exchangeCode", () => {
  test("trades the code for the refresh token and reads the account's address", async () => {
    const stub = serve({
      token: () =>
        jsonAnswer({
          access_token: "an-access-token",
          refresh_token: "a-new-token",
        }),
    });

    const exchanged = await realClient().exchangeCode("a-code");

    expect(exchanged).toEqual({
      refreshToken: "a-new-token",
      address: "owner@example.test",
    });
    const [, init] = callsTo(stub, "token")[0] ?? [];
    expect(formFields(init)).toEqual({
      code: "a-code",
      client_id: "a-client-id",
      client_secret: "a-client-secret",
      redirect_uri: `${SITE_ORIGIN}/oauth/google/callback`,
      grant_type: "authorization_code",
    });
    expect((callsTo(stub, "profile")[0]?.[1] as RequestInit).headers).toEqual({
      Authorization: "Bearer an-access-token",
    });
  });

  test("rejects with Google's error code, and no secret, when Google refuses the code", async () => {
    serve({
      token: () => jsonAnswer({ error: "redirect_uri_mismatch" }, BAD_REQUEST),
    });

    const failure = realClient().exchangeCode("a-code");

    await expect(failure).rejects.toThrow(/400.*redirect_uri_mismatch/);
    await expect(failure).rejects.not.toBeInstanceOf(AccessRevokedError);
    await expect(failure).rejects.not.toThrow(/a-code|a-client-secret/);
  });

  test("tells invalid_client from redirect_uri_mismatch", async () => {
    serve({
      token: () => jsonAnswer({ error: "invalid_client" }, UNAUTHORIZED),
    });

    await expect(realClient().exchangeCode("a-code")).rejects.toThrow(
      /invalid_client/,
    );
  });

  test("does not call a refused code a revoked access", async () => {
    serve({ token: () => jsonAnswer({ error: "invalid_grant" }, BAD_REQUEST) });

    await expect(
      realClient().exchangeCode("a-code"),
    ).rejects.not.toBeInstanceOf(AccessRevokedError);
  });

  test("rejects when the answer holds no refresh token", async () => {
    serve({ token: () => jsonAnswer({ access_token: "an-access-token" }) });

    await expect(realClient().exchangeCode("a-code")).rejects.toThrow(
      /no access token or refresh token/,
    );
  });
});

describe("the real client's listMessageIds", () => {
  test("returns the ids of two pages joined, asking for the last two days", async () => {
    const stub = serve({
      messages: (address) =>
        address.searchParams.get("pageToken") === "next-page"
          ? jsonAnswer({ messages: [{ id: "c", threadId: "t3" }] })
          : jsonAnswer({
              messages: [{ id: "a" }, { id: "b" }],
              nextPageToken: "next-page",
            }),
    });

    const ids = await realClient().listMessageIds(REFRESH_TOKEN, LABEL_NAME);

    expect(ids).toEqual(["a", "b", "c"]);
    const [tokenCall] = callsTo(stub, "token");
    expect(formFields(tokenCall?.[1])).toEqual({
      client_id: "a-client-id",
      client_secret: "a-client-secret",
      refresh_token: REFRESH_TOKEN,
      grant_type: "refresh_token",
    });
    const [firstPage, secondPage] = callsTo(stub, "messages");
    expect((firstPage?.[1] as RequestInit).headers).toEqual({
      Authorization: "Bearer an-access-token",
    });
    expect(
      Object.fromEntries(addressOf(firstPage?.[0] ?? "").searchParams),
    ).toEqual({
      labelIds: "Label_2",
      q: "newer_than:2d",
      maxResults: "500",
    });
    expect(addressOf(secondPage?.[0] ?? "").searchParams.get("pageToken")).toBe(
      "next-page",
    );
  });

  test("asks for messages after the given time, in Unix seconds, instead of two days", async () => {
    const stub = serve();

    await realClient().listMessageIds(
      REFRESH_TOKEN,
      LABEL_NAME,
      new Date("2026-12-08T15:00:00.500Z"),
    );

    const [page] = callsTo(stub, "messages");
    expect(addressOf(page?.[0] ?? "").searchParams.get("q")).toBe(
      "after:1796742000",
    );
  });

  test("treats an answer with no messages field as an empty page", async () => {
    serve({ messages: () => jsonAnswer({}) });

    await expect(
      realClient().listMessageIds(REFRESH_TOKEN, LABEL_NAME),
    ).resolves.toEqual([]);
  });

  test("throws, and asks for no messages, when no label has the name", async () => {
    const stub = serve({
      labels: () =>
        jsonAnswer({ labels: [{ id: "Label_1", name: "Job alerts 2" }] }),
    });

    await expect(
      realClient().listMessageIds(REFRESH_TOKEN, LABEL_NAME),
    ).rejects.toThrow(/label "Job alerts" was not found/);
    expect(callsTo(stub, "messages")).toHaveLength(0);
  });

  test("reads no variable about the site or the owner", async () => {
    serve();
    const keysRead: string[] = [];
    const environment = new Proxy(
      { ...ENVIRONMENT, OWNER_LOGIN: "o" },
      {
        get(target, key, receiver) {
          keysRead.push(String(key));
          return Reflect.get(target, key, receiver) as unknown;
        },
      },
    );

    await realClient(environment).listMessageIds(REFRESH_TOKEN, LABEL_NAME);

    expect(keysRead).toContain("GOOGLE_CLIENT_ID");
    expect(keysRead).toContain("GOOGLE_CLIENT_SECRET");
    expect(keysRead).not.toContain("APP_ORIGIN");
    expect(keysRead).not.toContain("OWNER_LOGIN");
  });

  test("throws when a listed message has no id", async () => {
    serve({ messages: () => jsonAnswer({ messages: [{ threadId: "t1" }] }) });

    await expect(
      realClient().listMessageIds(REFRESH_TOKEN, LABEL_NAME),
    ).rejects.toThrow(/no id/);
  });

  test("stops after a fixed number of pages when the next page token never ends", async () => {
    const stub = serve({
      messages: () =>
        jsonAnswer({ messages: [{ id: "a" }], nextPageToken: "again" }),
    });

    await expect(
      realClient().listMessageIds(REFRESH_TOKEN, LABEL_NAME),
    ).rejects.toThrow(/more than 100 pages/);
    expect(callsTo(stub, "messages")).toHaveLength(PAGE_LIMIT);
  });
});

describe("the real client's getMessage", () => {
  test("asks for the raw format and decodes the base64url message and the milliseconds", async () => {
    const stub = serve();

    const message = await realClient().getMessage(REFRESH_TOKEN, "id-1");

    expect(addressOf(callsTo(stub, "message")[0]?.[0] ?? "").href).toBe(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/id-1?format=raw",
    );
    expect(Buffer.from(message.raw).toString()).toBe(MESSAGE_TEXT);
    expect(message.receivedAt).toBe(
      new Date(Number(MILLISECONDS)).toISOString(),
    );
  });

  test("throws for an answer that is not ok, naming the status", async () => {
    serve({ message: () => jsonAnswer({}, SERVER_ERROR) });

    await expect(
      realClient().getMessage(REFRESH_TOKEN, "id-1"),
    ).rejects.toThrow(/500/);
  });

  test("throws for an answer that holds no raw message, or a raw message that is not text", async () => {
    for (const raw of [undefined, 7]) {
      serve({
        message: () => jsonAnswer({ raw, internalDate: MILLISECONDS }),
      });

      await expect(
        realClient().getMessage(REFRESH_TOKEN, "id-1"),
      ).rejects.toThrow(/no raw message/);
    }
  });

  test("throws for a received time that is missing, not numeric or out of range", async () => {
    const raw = Buffer.from(MESSAGE_TEXT).toString("base64url");
    for (const internalDate of [
      undefined,
      "yesterday",
      1.5,
      "99999999999999999",
    ]) {
      serve({ message: () => jsonAnswer({ raw, internalDate }) });

      await expect(
        realClient().getMessage(REFRESH_TOKEN, "id-1"),
      ).rejects.toThrow(/received time/);
    }
  });

  test("throws for an answer that is not a JSON object", async () => {
    serve({ message: () => new Response("<html>", { status: OK }) });

    await expect(
      realClient().getMessage(REFRESH_TOKEN, "id-1"),
    ).rejects.toThrow(/not JSON/);
  });
});

describe("the real client's refusals and failures", () => {
  test("throws AccessRevokedError when the token answer holds invalid_grant, whatever its status", async () => {
    serve({ token: () => jsonAnswer({ error: "invalid_grant" }, BAD_REQUEST) });

    await expect(
      realClient().listMessageIds(REFRESH_TOKEN, LABEL_NAME),
    ).rejects.toBeInstanceOf(AccessRevokedError);
  });

  test("throws another error, with Google's code and no token, for any other token failure", async () => {
    serve({
      token: () => jsonAnswer({ error: "invalid_client" }, UNAUTHORIZED),
    });

    const failure = realClient().getMessage(REFRESH_TOKEN, "id-1");

    await expect(failure).rejects.not.toBeInstanceOf(AccessRevokedError);
    await expect(failure).rejects.toThrow(/401.*invalid_client/);
    await expect(failure).rejects.not.toThrow(
      /a-refresh-token|a-client-secret/,
    );
  });

  test("throws another error for a 500 answer, with no token in its message", async () => {
    serve({ token: () => jsonAnswer({}, SERVER_ERROR) });

    const failure = realClient().listMessageIds(REFRESH_TOKEN, LABEL_NAME);

    await expect(failure).rejects.not.toBeInstanceOf(AccessRevokedError);
    await expect(failure).rejects.toThrow(/500/);
    await expect(failure).rejects.not.toThrow(/a-refresh-token/);
  });

  test("throws AccessRevokedError when a Gmail endpoint answers 401 to a new token", async () => {
    serve({
      message: () => jsonAnswer({ error: { code: 401 } }, UNAUTHORIZED),
    });

    await expect(
      realClient().getMessage(REFRESH_TOKEN, "id-1"),
    ).rejects.toBeInstanceOf(AccessRevokedError);
  });

  test("throws an error that is not AccessRevokedError when the request fails or times out", async () => {
    for (const failure of [
      new DOMException("The operation timed out.", "TimeoutError"),
      new TypeError("fetch failed"),
    ]) {
      vi.stubGlobal("fetch", () => Promise.reject(failure));

      const result = realClient().getMessage(REFRESH_TOKEN, "id-1");

      await expect(result).rejects.toThrow(
        /did not answer the access token request/,
      );
      await expect(result).rejects.not.toBeInstanceOf(AccessRevokedError);
    }
  });
});

describe("the real client's access token", () => {
  test("is requested once for two calls", async () => {
    const stub = serve();
    const client = realClient();

    await client.getMessage(REFRESH_TOKEN, "id-1");
    await client.getMessage(REFRESH_TOKEN, "id-2");

    expect(callsTo(stub, "token")).toHaveLength(1);
    expect(callsTo(stub, "message")).toHaveLength(2);
  });

  test("is requested again after it expires, with a margin", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-08T15:00:00.000Z"));
    const stub = serve();
    const client = realClient();
    await client.getMessage(REFRESH_TOKEN, "id-1");

    vi.setSystemTime(Date.now() + MILLISECONDS_BEFORE_REUSE_ENDS);
    await client.getMessage(REFRESH_TOKEN, "id-2");
    expect(callsTo(stub, "token")).toHaveLength(1);

    vi.setSystemTime(Date.now() + MILLISECONDS_AFTER_REUSE_ENDS);
    await client.getMessage(REFRESH_TOKEN, "id-3");
    expect(callsTo(stub, "token")).toHaveLength(2);
  });

  test("is not kept when Google gives no lifetime", async () => {
    const stub = serve({
      token: () => jsonAnswer({ access_token: "an-access-token" }),
    });
    const client = realClient();

    await client.getMessage(REFRESH_TOKEN, "id-1");
    await client.getMessage(REFRESH_TOKEN, "id-2");

    expect(callsTo(stub, "token")).toHaveLength(2);
  });

  test("is not shared between refresh tokens", async () => {
    const stub = serve();
    const client = realClient();

    await client.getMessage(REFRESH_TOKEN, "id-1");
    await client.getMessage("another-refresh-token", "id-1");

    expect(callsTo(stub, "token")).toHaveLength(2);
  });

  test("is dropped when Google refuses the refresh token, so the next call asks again", async () => {
    let isRevoked = true;
    const stub = serve({
      token: () =>
        isRevoked
          ? jsonAnswer({ error: "invalid_grant" }, BAD_REQUEST)
          : DEFAULT_ANSWERS.token(new URL("https://x.test/token")),
    });
    const client = realClient();
    await expect(
      client.getMessage(REFRESH_TOKEN, "id-1"),
    ).rejects.toBeInstanceOf(AccessRevokedError);

    isRevoked = false;
    await client.getMessage(REFRESH_TOKEN, "id-1");

    expect(callsTo(stub, "token")).toHaveLength(2);
  });

  test("is replaced once when a kept token gets a 401, and the call then succeeds", async () => {
    let messageCalls = 0;
    const stub = serve({
      message: () => {
        messageCalls += 1;
        return messageCalls === 2
          ? jsonAnswer({}, UNAUTHORIZED)
          : DEFAULT_ANSWERS.message(new URL("https://x.test/messages/1"));
      },
    });
    const client = realClient();
    await client.getMessage(REFRESH_TOKEN, "id-1");

    await expect(
      client.getMessage(REFRESH_TOKEN, "id-2"),
    ).resolves.toMatchObject({
      receivedAt: new Date(Number(MILLISECONDS)).toISOString(),
    });

    expect(callsTo(stub, "token")).toHaveLength(2);
    expect(callsTo(stub, "message")).toHaveLength(3);
  });
});
