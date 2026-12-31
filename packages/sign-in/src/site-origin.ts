import {
  type Environment,
  readVariable,
} from "@job-finder/utilities/environment";

export type SiteOriginSettings = {
  readonly siteOrigin: string;
};

function isOrigin(value: string): boolean {
  try {
    return new URL(value).origin === value;
  } catch {
    return false;
  }
}

export function readSiteOriginSettings(
  environment: Environment,
): SiteOriginSettings {
  return { siteOrigin: readVariable(environment, "APP_ORIGIN") };
}

export function validateSiteOriginSettings(
  environment: Environment,
): SiteOriginSettings {
  const settings = readSiteOriginSettings(environment);
  if (settings.siteOrigin.length === 0) {
    throw new Error(
      "APP_ORIGIN is not set. Set it to the origin the owner's browser uses, for example http://localhost:3000.",
    );
  }
  if (!isOrigin(settings.siteOrigin)) {
    throw new Error(
      `APP_ORIGIN must be an origin: a scheme and a host, with no path and no trailing slash. It is "${settings.siteOrigin}".`,
    );
  }
  return settings;
}

// A missing header fails.
export function isSiteOrigin(
  originHeader: string | null | undefined,
  siteOrigin: string,
): boolean {
  return (
    typeof originHeader === "string" &&
    siteOrigin.length > 0 &&
    originHeader === siteOrigin
  );
}

// WebAuthn's relying party id is the host name of the origin, without a port.
export function relyingPartyId(siteOrigin: string): string {
  return new URL(siteOrigin).hostname;
}
