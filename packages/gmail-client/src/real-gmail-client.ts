import {
  get,
  type HttpResponse,
  post,
} from "@job-finder/http-client/send-request";
import type { Environment } from "@job-finder/utilities/environment";
import { readSiteOriginSettings } from "@job-finder/sign-in/site-origin";
import { isObject } from "@job-finder/utilities/type-checks";
import {
  AccessRevokedError,
  callbackAddress,
  type ExchangedCode,
  type GmailClient,
  type GmailMessage,
} from "./gmail-client.ts";
import { readGmailSettings } from "./gmail-settings.ts";

const CONSENT_ADDRESS = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_ADDRESS = "https://oauth2.googleapis.com/token";
const GMAIL_ADDRESS = "https://gmail.googleapis.com/gmail/v1/users/me";
const READ_ONLY_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
const REVOKED_ERROR = "invalid_grant";
const UNAUTHORIZED = 401;
const REQUEST_TIMEOUT_MILLISECONDS = 20_000;
// An access token is dropped this long before Google says it expires, so a
// call never starts with a token that lapses on the way.
const TOKEN_SAFETY_MARGIN_MILLISECONDS = 60_000;
const MILLISECONDS_PER_SECOND = 1000;
const RECENT_MESSAGES_QUERY = "newer_than:2d";
const MESSAGES_PER_PAGE = "500";
// A stop for a nextPageToken that never ends: 100 pages is 50,000 messages.
const MAXIMUM_PAGES = 100;
// Google's error codes are lowercase words with underscores. Nothing else
// from an error answer goes into a message, so no secret can.
const ERROR_CODE = /^[a-z_]{1,64}$/;
const DIGITS = /^\d+$/;

export type ConsentRequest = {
  readonly clientId: string;
  readonly redirectAddress: string;
  readonly state: string;
};

// A pure function, so Vitest can check the address without calling Google.
export function buildConsentAddress(request: ConsentRequest): string {
  const query = new URLSearchParams({
    client_id: request.clientId,
    redirect_uri: request.redirectAddress,
    response_type: "code",
    scope: READ_ONLY_SCOPE,
    access_type: "offline",
    prompt: "consent",
    state: request.state,
  });
  return `${CONSENT_ADDRESS}?${query.toString()}`;
}

type JsonObject = Readonly<Record<string, unknown>>;

// The token endpoint says invalid_grant, whatever its status; a Gmail endpoint
// says 401.
type RevokedBy = "invalid-grant" | "unauthorized";

type GoogleRequest = {
  readonly address: string;
  readonly step: string;
  readonly form?: Record<string, string>;
  readonly bearerToken?: string;
  readonly revokedBy?: RevokedBy;
};

function isRefusal(
  revokedBy: RevokedBy | undefined,
  status: number,
  body: JsonObject,
): boolean {
  if (revokedBy === "invalid-grant") {
    return body.error === REVOKED_ERROR;
  }
  return revokedBy === "unauthorized" && status === UNAUTHORIZED;
}

function describeFailure(
  status: number,
  step: string,
  body: JsonObject,
): string {
  const { error } = body;
  const code =
    typeof error === "string" && ERROR_CODE.test(error) ? ` (${error})` : "";
  return `Google answered ${String(status)} to ${step}${code}.`;
}

async function sendRequest(request: GoogleRequest): Promise<HttpResponse> {
  try {
    const options = {
      timeoutMilliseconds: REQUEST_TIMEOUT_MILLISECONDS,
      bearerToken: request.bearerToken,
    };
    return request.form === undefined
      ? await get(request.address, options)
      : await post(request.address, request.form, {
          ...options,
          bodyType: "form",
        });
  } catch (error) {
    throw new Error(`Google did not answer ${request.step}.`, { cause: error });
  }
}

function readBody(response: HttpResponse): JsonObject | undefined {
  return isObject(response.json) ? response.json : undefined;
}

// The one place that calls Google, so every refusal becomes an
// AccessRevokedError here.
async function requestGoogle(request: GoogleRequest): Promise<JsonObject> {
  const response = await sendRequest(request);
  const body = readBody(response);
  if (isRefusal(request.revokedBy, response.status, body ?? {})) {
    throw new AccessRevokedError();
  }
  if (!response.isSuccess) {
    throw new Error(describeFailure(response.status, request.step, body ?? {}));
  }
  if (body === undefined) {
    throw new Error(`Google's answer to ${request.step} was not JSON.`);
  }
  return body;
}

function requestGmail(
  accessToken: string,
  path: string,
  step: string,
): Promise<JsonObject> {
  return requestGoogle({
    address: `${GMAIL_ADDRESS}${path}`,
    step,
    bearerToken: accessToken,
    revokedBy: "unauthorized",
  });
}

async function exchangeAuthorizationCode(
  environment: Environment,
  code: string,
): Promise<{ accessToken: string; refreshToken: string }> {
  const { clientId, clientSecret } = readGmailSettings(environment);
  const { siteOrigin } = readSiteOriginSettings(environment);
  const body = await requestGoogle({
    address: TOKEN_ADDRESS,
    step: "the token request",
    form: {
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: callbackAddress(siteOrigin),
      grant_type: "authorization_code",
    },
  });
  const { access_token: accessToken, refresh_token: refreshToken } = body;
  if (typeof accessToken !== "string" || typeof refreshToken !== "string") {
    throw new Error("Google's answer held no access token or refresh token.");
  }
  return { accessToken, refreshToken };
}

async function requestAddress(accessToken: string): Promise<string> {
  const body = await requestGoogle({
    address: `${GMAIL_ADDRESS}/profile`,
    step: "the profile request",
    bearerToken: accessToken,
  });
  if (typeof body.emailAddress !== "string" || body.emailAddress === "") {
    throw new Error("Google's profile held no email address.");
  }
  return body.emailAddress;
}

type CachedToken = {
  readonly refreshToken: string;
  readonly accessToken: string;
  readonly expiresAt: number;
};

// An answer with no expires_in gets an expiry that has already passed, so it
// is used once and never again.
async function requestAccessToken(
  environment: Environment,
  refreshToken: string,
): Promise<CachedToken> {
  const { clientId, clientSecret } = readGmailSettings(environment);
  const body = await requestGoogle({
    address: TOKEN_ADDRESS,
    step: "the access token request",
    form: {
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    },
    revokedBy: "invalid-grant",
  });
  const { access_token: accessToken, expires_in: lifetime } = body;
  if (typeof accessToken !== "string" || accessToken === "") {
    throw new Error("Google's answer held no access token.");
  }
  const seconds = typeof lifetime === "number" ? lifetime : 0;
  const lifetimeMilliseconds = seconds * MILLISECONDS_PER_SECOND;
  return {
    refreshToken,
    accessToken,
    expiresAt:
      Date.now() + lifetimeMilliseconds - TOKEN_SAFETY_MARGIN_MILLISECONDS,
  };
}

type Authorized = <Result>(
  refreshToken: string,
  call: (accessToken: string) => Promise<Result>,
) => Promise<Result>;

// The token is kept until shortly before it expires, so a check with many
// messages asks Google for one. When a kept token is refused, the call is tried
// once more with a new one before the access counts as revoked.
function createAuthorized(environment: Environment): Authorized {
  let cached: CachedToken | undefined;

  function keptAccessToken(refreshToken: string): string | undefined {
    return cached?.refreshToken === refreshToken &&
      Date.now() < cached.expiresAt
      ? cached.accessToken
      : undefined;
  }

  async function accessTokenFor(refreshToken: string): Promise<string> {
    const kept = keptAccessToken(refreshToken);
    if (kept !== undefined) {
      return kept;
    }
    cached = await requestAccessToken(environment, refreshToken);
    return cached.accessToken;
  }

  async function authorized<Result>(
    refreshToken: string,
    call: (accessToken: string) => Promise<Result>,
  ): Promise<Result> {
    const isKept = keptAccessToken(refreshToken) !== undefined;
    try {
      return await call(await accessTokenFor(refreshToken));
    } catch (error) {
      if (!(error instanceof AccessRevokedError)) {
        throw error;
      }
      cached = undefined;
      if (isKept) {
        return authorized(refreshToken, call);
      }
      throw error;
    }
  }

  return authorized;
}

async function findLabelId(
  accessToken: string,
  labelName: string,
): Promise<string> {
  const body = await requestGmail(accessToken, "/labels", "the labels request");
  const labels: readonly unknown[] = Array.isArray(body.labels)
    ? body.labels
    : [];
  for (const label of labels) {
    if (
      isObject(label) &&
      label.name === labelName &&
      typeof label.id === "string"
    ) {
      return label.id;
    }
  }
  throw new Error(`The Gmail label "${labelName}" was not found.`);
}

function messagesQuery(since: Date | undefined): string {
  if (since === undefined) {
    return RECENT_MESSAGES_QUERY;
  }
  const seconds = Math.floor(since.getTime() / MILLISECONDS_PER_SECOND);
  if (!Number.isFinite(seconds)) {
    throw new Error("The time to list messages from is not a valid date.");
  }
  return `after:${String(seconds)}`;
}

function readMessageId(message: unknown): string {
  if (!isObject(message) || typeof message.id !== "string") {
    throw new Error("Google listed a message with no id.");
  }
  return message.id;
}

async function listMessageIdsOfLabel(
  accessToken: string,
  labelId: string,
  query: string,
): Promise<string[]> {
  const ids: string[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < MAXIMUM_PAGES; page += 1) {
    const parameters = new URLSearchParams({
      labelIds: labelId,
      q: query,
      maxResults: MESSAGES_PER_PAGE,
    });
    if (pageToken !== undefined) {
      parameters.set("pageToken", pageToken);
    }
    const body = await requestGmail(
      accessToken,
      `/messages?${parameters.toString()}`,
      "the messages request",
    );
    const messages: readonly unknown[] = Array.isArray(body.messages)
      ? body.messages
      : [];
    ids.push(...messages.map(readMessageId));
    if (typeof body.nextPageToken !== "string" || body.nextPageToken === "") {
      return ids;
    }
    pageToken = body.nextPageToken;
  }
  throw new Error(
    `The label holds more than ${String(MAXIMUM_PAGES)} pages of messages.`,
  );
}

// format=raw works with the read-only scope. internalDate is in milliseconds
// since 1970.
async function requestRawMessage(
  accessToken: string,
  messageId: string,
): Promise<GmailMessage> {
  const body = await requestGmail(
    accessToken,
    `/messages/${encodeURIComponent(messageId)}?format=raw`,
    "the message request",
  );
  const { raw, internalDate } = body;
  if (typeof raw !== "string") {
    throw new Error("Google's answer held no raw message.");
  }
  if (typeof internalDate !== "string" || !DIGITS.test(internalDate)) {
    throw new Error("Google's answer held no readable received time.");
  }
  const receivedAt = new Date(Number(internalDate));
  if (Number.isNaN(receivedAt.getTime())) {
    throw new Error("Google's answer held no readable received time.");
  }
  return {
    raw: new Uint8Array(Buffer.from(raw, "base64url")),
    receivedAt: receivedAt.toISOString(),
  };
}

// The environment is read when an operation is called, not when the client
// is chosen: the worker has no APP_ORIGIN and must still choose a client.
export function createRealGmailClient(environment: Environment): GmailClient {
  const authorized = createAuthorized(environment);
  return {
    consentAddress(state) {
      const { clientId } = readGmailSettings(environment);
      const { siteOrigin } = readSiteOriginSettings(environment);
      return buildConsentAddress({
        clientId,
        redirectAddress: callbackAddress(siteOrigin),
        state,
      });
    },
    async exchangeCode(code): Promise<ExchangedCode> {
      const tokens = await exchangeAuthorizationCode(environment, code);
      return {
        refreshToken: tokens.refreshToken,
        address: await requestAddress(tokens.accessToken),
      };
    },
    listMessageIds(refreshToken, labelName, since): Promise<string[]> {
      return authorized(refreshToken, async (accessToken) =>
        listMessageIdsOfLabel(
          accessToken,
          await findLabelId(accessToken, labelName),
          messagesQuery(since),
        ),
      );
    },
    getMessage(refreshToken, messageId): Promise<GmailMessage> {
      return authorized(refreshToken, (accessToken) =>
        requestRawMessage(accessToken, messageId),
      );
    },
  };
}
