import {
  enrollPasskeyWithInvite,
  isDeviceInviteUsable,
} from "@job-finder/sign-in/device-invite";
import { deviceLabel } from "@job-finder/sign-in/device-label";
import {
  type EnrolledPasskey,
  enrollFirstPasskey,
  isEnrollmentAllowed,
  ownerUserId,
} from "@job-finder/sign-in/enrollment";
import { readOwnerLoginSettings } from "@job-finder/sign-in/owner-login";
import type { NewSessionResult } from "@job-finder/sign-in/session";
import {
  isSiteOrigin,
  readSiteOriginSettings,
  relyingPartyId,
} from "@job-finder/sign-in/site-origin";
import {
  type ChallengePurpose,
  consumeChallenge,
  storeChallenge,
} from "@job-finder/sign-in/webauthn-challenge";
import {
  type Database,
  getSharedDatabase,
} from "@job-finder/database/database-connection";
import { listPasskeyCredentialIds } from "@job-finder/database/passkey-queries";
import {
  generateRegistrationOptions,
  type RegistrationResponseJSON,
  type VerifiedRegistrationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { logFailure } from "../../../request/failure-log";
import { DEVICE_CODE_HEADER } from "./device-code-header";
import {
  failedResponse,
  forbiddenResponse,
  noStoreJson,
  sessionStartedResponse,
} from "./status-responses";
import {
  type ParsedWebauthnResponse,
  readWebauthnResponse,
} from "./webauthn-response-body";

const RELYING_PARTY_NAME = "Job Finder";

// storePasskey returns undefined, and stores nothing, when the gate has closed
// since the request was checked.
type OpenedRegistration = {
  readonly database: Database;
  readonly siteOrigin: string;
  readonly ownerLogin: string;
  readonly storePasskey: (
    passkey: EnrolledPasskey,
  ) => NewSessionResult | undefined;
};

// Enrollment and add-device are the same WebAuthn ceremony behind two gates.
type RegistrationFlow = {
  readonly purpose: ChallengePurpose;
  readonly openGate: (request: Request) => OpenedRegistration | undefined;
};

function openFirstPasskeyGate(
  request: Request,
): OpenedRegistration | undefined {
  const { siteOrigin } = readSiteOriginSettings(process.env);
  if (!isSiteOrigin(request.headers.get("origin"), siteOrigin)) {
    return undefined;
  }
  const database = getSharedDatabase(process.env);
  if (!isEnrollmentAllowed(database)) {
    return undefined;
  }
  const { ownerLogin } = readOwnerLoginSettings(process.env);
  return {
    database,
    siteOrigin,
    ownerLogin,
    storePasskey: (passkey) => enrollFirstPasskey(database, passkey),
  };
}

function openAddedDeviceGate(request: Request): OpenedRegistration | undefined {
  const { siteOrigin } = readSiteOriginSettings(process.env);
  const code = request.headers.get(DEVICE_CODE_HEADER);
  if (!isSiteOrigin(request.headers.get("origin"), siteOrigin) || !code) {
    return undefined;
  }
  const database = getSharedDatabase(process.env);
  if (!isDeviceInviteUsable(database, code)) {
    return undefined;
  }
  const { ownerLogin } = readOwnerLoginSettings(process.env);
  return {
    database,
    siteOrigin,
    ownerLogin,
    storePasskey: (passkey) => enrollPasskeyWithInvite(database, code, passkey),
  };
}

const FIRST_PASSKEY: RegistrationFlow = {
  purpose: "enroll",
  openGate: openFirstPasskeyGate,
};

const ADDED_DEVICE: RegistrationFlow = {
  purpose: "add_device",
  openGate: openAddedDeviceGate,
};

// Passkeys that already exist are excluded, so a device that holds one is not
// given a second.
async function respondWithRegistrationOptions(
  flow: RegistrationFlow,
  request: Request,
): Promise<Response> {
  const opened = flow.openGate(request);
  if (opened === undefined) {
    return forbiddenResponse();
  }
  const options = await generateRegistrationOptions({
    rpName: RELYING_PARTY_NAME,
    rpID: relyingPartyId(opened.siteOrigin),
    userName: opened.ownerLogin,
    userDisplayName: opened.ownerLogin,
    userID: ownerUserId(opened.ownerLogin),
    attestationType: "none",
    excludeCredentials: listPasskeyCredentialIds(opened.database).map((id) => ({
      id,
    })),
    authenticatorSelection: {
      residentKey: "required",
      userVerification: "required",
    },
  });
  storeChallenge(opened.database, options.challenge, flow.purpose);
  return noStoreJson(options);
}

async function verifyRegistration(
  siteOrigin: string,
  { body, challenge }: ParsedWebauthnResponse<RegistrationResponseJSON>,
): Promise<VerifiedRegistrationResponse | undefined> {
  try {
    return await verifyRegistrationResponse({
      response: body,
      expectedChallenge: challenge,
      expectedOrigin: siteOrigin,
      expectedRPID: relyingPartyId(siteOrigin),
      requireUserVerification: true,
    });
  } catch (error) {
    logFailure("A new passkey was refused", error);
    return undefined;
  }
}

// The challenge is deleted whether verification passes or fails.
async function respondToRegistrationVerification(
  flow: RegistrationFlow,
  request: Request,
): Promise<Response> {
  const opened = flow.openGate(request);
  if (opened === undefined) {
    return forbiddenResponse();
  }
  const read = await readWebauthnResponse<RegistrationResponseJSON>(request);
  if (
    read === undefined ||
    !consumeChallenge(opened.database, read.challenge, flow.purpose)
  ) {
    return failedResponse();
  }
  const verification = await verifyRegistration(opened.siteOrigin, read);
  if (verification?.verified !== true) {
    return failedResponse();
  }
  const { credential } = verification.registrationInfo;
  const enrolled = opened.storePasskey({
    credentialId: credential.id,
    publicKey: credential.publicKey,
    signCount: credential.counter,
    transports: credential.transports,
    name: deviceLabel(request.headers.get("user-agent")),
  });
  return enrolled === undefined
    ? forbiddenResponse()
    : sessionStartedResponse(enrolled.token);
}

export function respondWithEnrollmentOptions(
  request: Request,
): Promise<Response> {
  return respondWithRegistrationOptions(FIRST_PASSKEY, request);
}

export function respondToEnrollmentVerification(
  request: Request,
): Promise<Response> {
  return respondToRegistrationVerification(FIRST_PASSKEY, request);
}

export function respondWithAddDeviceOptions(
  request: Request,
): Promise<Response> {
  return respondWithRegistrationOptions(ADDED_DEVICE, request);
}

export function respondToAddDeviceVerification(
  request: Request,
): Promise<Response> {
  return respondToRegistrationVerification(ADDED_DEVICE, request);
}
