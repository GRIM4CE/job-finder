import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Environment } from "@job-finder/utilities/environment";
import { readSiteOriginSettings } from "@job-finder/sign-in/site-origin";
import {
  AccessRevokedError,
  callbackAddress,
  type GmailClient,
  type GmailMessage,
} from "./gmail-client.ts";

export const FAKE_AUTHORIZATION_CODE = "fake-code";
export const FAKE_REFRESH_TOKEN = "fake-refresh-token";
export const FAKE_GMAIL_ADDRESS = "owner@example.test";

const REVOKED_ACCESS = "revoked";
const MESSAGE_EXTENSION = ".eml";
const HEADER_END = /\r?\n\r?\n/;
const FOLDED_LINE = /\r?\n[ \t]+/g;
const DATE_HEADER = /^Date:[ \t]*(.*)$/im;

function listFolderMessageIds(folder: string | undefined): string[] {
  if (folder === undefined || folder === "" || !existsSync(folder)) {
    return [];
  }
  return readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(MESSAGE_EXTENSION))
    .map((entry) => entry.name.slice(0, -MESSAGE_EXTENSION.length))
    .toSorted();
}

function receivedAtOf(raw: Uint8Array, messageId: string): string {
  const headers = Buffer.from(raw).toString("latin1").split(HEADER_END)[0];
  const value = DATE_HEADER.exec(
    (headers ?? "").replaceAll(FOLDED_LINE, " "),
  )?.[1];
  const receivedAt = new Date(value ?? "");
  if (Number.isNaN(receivedAt.getTime())) {
    throw new Error(
      `The fake message ${messageId} has no readable Date header.`,
    );
  }
  return receivedAt.toISOString();
}

function readFolderMessage(
  folder: string | undefined,
  messageId: string,
): GmailMessage {
  if (
    folder === undefined ||
    !listFolderMessageIds(folder).includes(messageId)
  ) {
    throw new Error(`The fake client has no message ${messageId}.`);
  }
  const raw = new Uint8Array(
    readFileSync(path.join(folder, `${messageId}${MESSAGE_EXTENSION}`)),
  );
  return { raw, receivedAt: receivedAtOf(raw, messageId) };
}

// An error thrown inside a promise's executor rejects the promise.
function answer<Result>(
  environment: Environment,
  refreshToken: string,
  work: () => Result,
): Promise<Result> {
  return new Promise((resolve) => {
    if (
      environment.GMAIL_FAKE_ACCESS === REVOKED_ACCESS ||
      refreshToken !== FAKE_REFRESH_TOKEN
    ) {
      throw new AccessRevokedError();
    }
    resolve(work());
  });
}

// For tests and local development. A message's id is the name of its .eml file
// in GMAIL_FAKE_MESSAGES_PATH. It applies no time window and ignores `since`.
export function createFakeGmailClient(environment: Environment): GmailClient {
  return {
    consentAddress(state) {
      const query = new URLSearchParams({
        code: FAKE_AUTHORIZATION_CODE,
        state,
      });
      const { siteOrigin } = readSiteOriginSettings(environment);
      return `${callbackAddress(siteOrigin)}?${query.toString()}`;
    },
    exchangeCode(code) {
      if (code !== FAKE_AUTHORIZATION_CODE) {
        return Promise.reject(new Error("The fake client refused the code."));
      }
      return Promise.resolve({
        refreshToken: FAKE_REFRESH_TOKEN,
        address: FAKE_GMAIL_ADDRESS,
      });
    },
    listMessageIds(refreshToken) {
      return answer(environment, refreshToken, () =>
        listFolderMessageIds(environment.GMAIL_FAKE_MESSAGES_PATH),
      );
    },
    getMessage(refreshToken, messageId) {
      return answer(environment, refreshToken, () =>
        readFolderMessage(environment.GMAIL_FAKE_MESSAGES_PATH, messageId),
      );
    },
  };
}
