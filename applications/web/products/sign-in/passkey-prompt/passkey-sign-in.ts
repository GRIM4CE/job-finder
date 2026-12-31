import { isSignCountAccepted, recordSignIn } from "@job-finder/sign-in/sign-in";
import {
  isSiteOrigin,
  readSiteOriginSettings,
  relyingPartyId,
} from "@job-finder/sign-in/site-origin";
import {
  consumeChallenge,
  storeChallenge,
} from "@job-finder/sign-in/webauthn-challenge";
import {
  type Database,
  getSharedDatabase,
} from "@job-finder/database/database-connection";
import {
  findPasskeyByCredentialId,
  type PasskeyRow,
} from "@job-finder/database/passkey-queries";
import {
  type AuthenticationResponseJSON,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";
import { logFailure } from "../../../request/failure-log";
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

// The library's own sign count check is stricter than the app's rule, so it
// is given zero, which turns it off, and isSignCountAccepted() checks instead.
const COUNT_LEFT_TO_THE_APP = 0;

type SignInContext = {
  readonly database: Database;
  readonly siteOrigin: string;
};

function openSignInContext(request: Request): SignInContext | undefined {
  const { siteOrigin } = readSiteOriginSettings(process.env);
  if (!isSiteOrigin(request.headers.get("origin"), siteOrigin)) {
    return undefined;
  }
  return { database: getSharedDatabase(process.env), siteOrigin };
}

// No list of allowed credentials is sent, so the browser offers any passkey it
// holds for this site.
export async function respondWithSignInOptions(
  request: Request,
): Promise<Response> {
  const context = openSignInContext(request);
  if (context === undefined) {
    return forbiddenResponse();
  }
  const options = await generateAuthenticationOptions({
    rpID: relyingPartyId(context.siteOrigin),
    userVerification: "required",
  });
  storeChallenge(context.database, options.challenge, "sign_in");
  return noStoreJson(options);
}

async function verifiedSignCount(
  context: SignInContext,
  { body, challenge }: ParsedWebauthnResponse<AuthenticationResponseJSON>,
  passkey: PasskeyRow,
): Promise<number | undefined> {
  try {
    const verification = await verifyAuthenticationResponse({
      response: body,
      expectedChallenge: challenge,
      expectedOrigin: context.siteOrigin,
      expectedRPID: relyingPartyId(context.siteOrigin),
      credential: {
        id: passkey.credential_id,
        publicKey: new Uint8Array(passkey.public_key),
        counter: COUNT_LEFT_TO_THE_APP,
      },
      requireUserVerification: true,
    });
    return verification.verified
      ? verification.authenticationInfo.newCounter
      : undefined;
  } catch (error) {
    logFailure("A passkey sign-in was refused", error);
    return undefined;
  }
}

// The challenge is deleted whether verification passes or fails.
export async function respondToSignInVerification(
  request: Request,
): Promise<Response> {
  const context = openSignInContext(request);
  if (context === undefined) {
    return forbiddenResponse();
  }
  const read = await readWebauthnResponse<AuthenticationResponseJSON>(request);
  if (
    read === undefined ||
    !consumeChallenge(context.database, read.challenge, "sign_in")
  ) {
    return failedResponse();
  }
  const passkey = findPasskeyByCredentialId(context.database, read.body.id);
  if (passkey === undefined) {
    return failedResponse();
  }
  const signCount = await verifiedSignCount(context, read, passkey);
  if (
    signCount === undefined ||
    !isSignCountAccepted(passkey.sign_count, signCount)
  ) {
    return failedResponse();
  }
  const { token } = recordSignIn(context.database, passkey.id, signCount);
  return sessionStartedResponse(token);
}
