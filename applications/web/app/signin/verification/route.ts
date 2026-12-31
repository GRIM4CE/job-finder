import { respondToSignInVerification } from "../../../products/sign-in/passkey-prompt/passkey-sign-in";

export function POST(request: Request): Promise<Response> {
  return respondToSignInVerification(request);
}
