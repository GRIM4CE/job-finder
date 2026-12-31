import { isObject } from "@job-finder/utilities/type-checks";
import { decodeClientDataJSON } from "@simplewebauthn/server/helpers";

type HasClientData = { id: string; response: { clientDataJSON: string } };

export type ParsedWebauthnResponse<Body extends HasClientData> = {
  readonly body: Body;
  readonly challenge: string;
};

function hasClientData(body: unknown): body is HasClientData {
  return (
    isObject(body) &&
    typeof body.id === "string" &&
    isObject(body.response) &&
    typeof body.response.clientDataJSON === "string"
  );
}

// The decoded client data is whatever the browser sent, so the challenge is
// checked here, not trusted from the library's type.
function readChallenge(clientData: unknown): string | undefined {
  return isObject(clientData) && typeof clientData.challenge === "string"
    ? clientData.challenge
    : undefined;
}

// Checks only the fields the app itself uses; the library's verification checks
// the rest of the body.
export async function readWebauthnResponse<Body extends HasClientData>(
  request: Request,
): Promise<ParsedWebauthnResponse<Body> | undefined> {
  try {
    const body: unknown = await request.json();
    if (!hasClientData(body)) {
      return undefined;
    }
    const challenge = readChallenge(
      decodeClientDataJSON(body.response.clientDataJSON),
    );
    return challenge === undefined
      ? undefined
      : { body: body as Body, challenge };
  } catch {
    return undefined;
  }
}
