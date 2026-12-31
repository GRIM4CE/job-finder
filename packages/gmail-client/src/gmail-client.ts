export const ALERT_LABEL = "Job alerts";

export const MAIL_POLL_INTERVAL_MINUTES = 15;

// Defined here because Settings reads the task's latest result and the web app
// may not import the worker.
export const POLL_MAIL_TASK_KIND = "poll_mail";

// Retrying cannot help: the owner has to connect Gmail again (record 0004).
export class AccessRevokedError extends Error {
  constructor(message = "Google no longer accepts the saved access.") {
    super(message);
    this.name = "AccessRevokedError";
  }
}

const CALLBACK_PATH = "/oauth/google/callback";

export function callbackAddress(siteOrigin: string): string {
  return `${siteOrigin}${CALLBACK_PATH}`;
}

export type GmailMessage = {
  readonly raw: Uint8Array;
  // ISO 8601 UTC text with milliseconds.
  readonly receivedAt: string;
};

export type ExchangedCode = {
  readonly refreshToken: string;
  readonly address: string;
};

// Tests never call Google (record 0014): they use the fake client.
export type GmailClient = {
  consentAddress(state: string): string;
  exchangeCode(code: string): Promise<ExchangedCode>;
  // Without `since` it looks back two days, so a caller that checks less often
  // passes the time of its last check. Rejects with AccessRevokedError when
  // Google refuses the token.
  listMessageIds(
    refreshToken: string,
    labelName: string,
    since?: Date,
  ): Promise<string[]>;
  // Rejects with AccessRevokedError when Google refuses the token.
  getMessage(refreshToken: string, messageId: string): Promise<GmailMessage>;
};
