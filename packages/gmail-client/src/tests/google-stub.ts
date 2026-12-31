import { vi } from "vitest";

export const LABEL_NAME = "Job alerts";
export const OK = 200;
export const BAD_REQUEST = 400;
export const UNAUTHORIZED = 401;
export const SERVER_ERROR = 500;
export const MESSAGE_TEXT = "From: a@example.test\r\n\r\nHello, world.\r\n";
export const MILLISECONDS = "1796742000000";
const TOKEN_LIFETIME_SECONDS = 3600;

export function jsonAnswer(body: unknown, status = OK): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export function addressOf(input: string | URL | Request): URL {
  return new URL(input instanceof Request ? input.url : input);
}

export type Answer = (address: URL) => Response;
export type Answers = {
  token: Answer;
  profile: Answer;
  labels: Answer;
  messages: Answer;
  message: Answer;
};

export const DEFAULT_ANSWERS: Answers = {
  token: () =>
    jsonAnswer({
      access_token: "an-access-token",
      expires_in: TOKEN_LIFETIME_SECONDS,
    }),
  profile: () => jsonAnswer({ emailAddress: "owner@example.test" }),
  labels: () =>
    jsonAnswer({
      labels: [
        { id: "Label_1", name: "Other" },
        { id: "Label_2", name: LABEL_NAME },
      ],
    }),
  messages: () => jsonAnswer({ messages: [{ id: "a", threadId: "t1" }] }),
  message: () =>
    jsonAnswer({
      raw: Buffer.from(MESSAGE_TEXT).toString("base64url"),
      internalDate: MILLISECONDS,
    }),
};

function routeOf(address: URL): keyof Answers {
  const { pathname } = address;
  if (pathname === "/token") {
    return "token";
  }
  if (pathname.endsWith("/profile")) {
    return "profile";
  }
  if (pathname.endsWith("/labels")) {
    return "labels";
  }
  return pathname.endsWith("/messages") ? "messages" : "message";
}

// Replaces the global fetch, so no test calls Google.
export function serve(overrides: Partial<Answers> = {}) {
  const answers = { ...DEFAULT_ANSWERS, ...overrides };
  const stub = vi.fn((...call: [string | URL | Request, RequestInit?]) => {
    const address = addressOf(call[0]);
    return Promise.resolve(answers[routeOf(address)](address));
  });
  vi.stubGlobal("fetch", stub);
  return stub;
}

// A plain object, so a test does not depend on the order of the fields.
export function formFields(
  init: RequestInit | undefined,
): Record<string, string> {
  return Object.fromEntries(init?.body as URLSearchParams);
}

export function callsTo(stub: ReturnType<typeof serve>, route: keyof Answers) {
  return stub.mock.calls.filter(
    ([input]) => routeOf(addressOf(input)) === route,
  );
}
