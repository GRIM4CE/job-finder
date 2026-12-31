import { getSharedDatabase } from "@job-finder/database/database-connection";
import { saveMailAccount } from "@job-finder/database/mail-account-queries";
import { ALERT_LABEL } from "@job-finder/gmail-client/gmail-client";
import { chooseGmailClient } from "@job-finder/gmail-client/choose-gmail-client";
import { readGmailSettings } from "@job-finder/gmail-client/gmail-settings";
import { acceptOauthState } from "@job-finder/gmail-client/oauth-state";
import { encryptToken } from "@job-finder/gmail-client/token-encryption";
import { redirect } from "next/navigation";
import { logFailure } from "../../../request/failure-log";
import { requireSignedInSession } from "../../../request/signed-in-session";

const RETURNED_PARAMETER = "returned";
const RETURNED_VALUE = "1";
const SUCCESS_ADDRESS = "/settings";
const FAILURE_ADDRESS = "/settings?gmail=failed";
const OK_STATUS = 200;

// The session cookie is SameSite=Strict, so it is missing on the navigation
// from Google's consent page. This answer changes nothing; its Refresh header
// loads the same address from the app's own origin, with the cookie.
function firstStepResponse(url: URL): Response {
  const query = new URLSearchParams(url.search);
  query.set(RETURNED_PARAMETER, RETURNED_VALUE);
  return new Response("", {
    status: OK_STATUS,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      Refresh: `0;url=${url.pathname}?${query.toString()}`,
    },
  });
}

async function connectAccount(code: string): Promise<boolean> {
  try {
    const { refreshToken, address } = await chooseGmailClient(
      process.env,
    ).client.exchangeCode(code);
    const { tokenKey } = readGmailSettings(process.env);
    saveMailAccount(getSharedDatabase(process.env), {
      address,
      refreshTokenEnc: encryptToken(refreshToken, tokenKey),
      labelFilter: ALERT_LABEL,
      savedAt: new Date().toISOString(),
    });
    return true;
  } catch (error) {
    logFailure("Gmail was not connected", error);
    return false;
  }
}

// A navigation carries no Origin header, so the single-use state is the
// protection (record 0055). Never log the code, the state or the tokens.
export async function handleGmailCallback(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (url.searchParams.get(RETURNED_PARAMETER) !== RETURNED_VALUE) {
    return firstStepResponse(url);
  }
  await requireSignedInSession();
  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  const isStateAccepted =
    state !== null && acceptOauthState(getSharedDatabase(process.env), state);
  const isConnected =
    isStateAccepted &&
    code !== null &&
    !url.searchParams.has("error") &&
    (await connectAccount(code));
  redirect(isConnected ? SUCCESS_ADDRESS : FAILURE_ADDRESS);
}
