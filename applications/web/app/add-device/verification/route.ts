import { respondToAddDeviceVerification } from "../../../products/sign-in/passkey-prompt/passkey-registration";

export function POST(request: Request): Promise<Response> {
  return respondToAddDeviceVerification(request);
}
