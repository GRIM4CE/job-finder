import {
  type Environment,
  readClientChoice,
  readVariable,
} from "@job-finder/utilities/environment";

// No file this one imports may import a node: module: instrumentation.ts
// loads it, and it is also compiled for the Edge runtime. The key is
// decoded with the global Buffer for that reason.
export const TOKEN_KEY_BYTES = 32;

export type GmailSettings = {
  readonly clientId: string;
  readonly clientSecret: string;
  readonly tokenKey: Uint8Array;
};

// Checks nothing; validateGmailSettings does.
export function readGmailSettings(environment: Environment): GmailSettings {
  return {
    clientId: readVariable(environment, "GOOGLE_CLIENT_ID"),
    clientSecret: readVariable(environment, "GOOGLE_CLIENT_SECRET"),
    tokenKey: Buffer.from(readVariable(environment, "TOKEN_ENC_KEY"), "base64"),
  };
}

export function validateGmailSettings(environment: Environment): GmailSettings {
  const isFake = readClientChoice(environment, "GMAIL_CLIENT") === "fake";
  const settings = readGmailSettings(environment);
  if (settings.tokenKey.length !== TOKEN_KEY_BYTES) {
    throw new Error(
      `TOKEN_ENC_KEY must be ${String(TOKEN_KEY_BYTES)} random bytes, base64 encoded. Make one with: openssl rand -base64 32`,
    );
  }
  if (!isFake && settings.clientId === "") {
    throw new Error(
      "GOOGLE_CLIENT_ID is not set. Set it to the Google OAuth client's id.",
    );
  }
  if (!isFake && settings.clientSecret === "") {
    throw new Error(
      "GOOGLE_CLIENT_SECRET is not set. Set it to the Google OAuth client's secret.",
    );
  }
  return settings;
}
