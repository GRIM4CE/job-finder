export type OwnerLoginSettings = {
  readonly ownerLogin: string;
  readonly shouldAssumeOwnerLogin: boolean;
};

import {
  type Environment,
  readVariable,
} from "@job-finder/utilities/environment";

const ASSUME_FLAG_ON = "true";
const PRODUCTION = "production";

function normalizeLogin(login: string | null | undefined): string {
  return (login ?? "").trim().toLowerCase();
}

export function isOwnerLogin(
  headerValue: string | null | undefined,
  ownerLogin: string,
): boolean {
  const requestLogin = normalizeLogin(headerValue);
  return requestLogin.length > 0 && requestLogin === normalizeLogin(ownerLogin);
}

export function isOwnerRequest(
  headerValue: string | null | undefined,
  settings: OwnerLoginSettings,
): boolean {
  return (
    settings.shouldAssumeOwnerLogin ||
    isOwnerLogin(headerValue, settings.ownerLogin)
  );
}

function isAssumeFlagOn(environment: Environment): boolean {
  return environment.DEV_ASSUME_OWNER_LOGIN === ASSUME_FLAG_ON;
}

// The request proxy reads the settings on every request and never validates
// them, so the flag is ignored in production here, not only in validation.
export function readOwnerLoginSettings(
  environment: Environment,
): OwnerLoginSettings {
  return {
    ownerLogin: readVariable(environment, "OWNER_LOGIN"),
    shouldAssumeOwnerLogin:
      isAssumeFlagOn(environment) && environment.NODE_ENV !== PRODUCTION,
  };
}

export function validateOwnerLoginSettings(
  environment: Environment,
): OwnerLoginSettings {
  const settings = readOwnerLoginSettings(environment);
  if (settings.ownerLogin.length === 0) {
    throw new Error(
      "OWNER_LOGIN is not set. Set it to the Tailscale login that owns this app.",
    );
  }
  if (isAssumeFlagOn(environment) && environment.NODE_ENV === PRODUCTION) {
    throw new Error(
      "DEV_ASSUME_OWNER_LOGIN must not be true when NODE_ENV is production. It is for local development only.",
    );
  }
  return settings;
}
