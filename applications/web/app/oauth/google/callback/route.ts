import { handleGmailCallback } from "../../../../products/gmail-connection/connect/gmail-callback";

export function GET(request: Request): Promise<Response> {
  return handleGmailCallback(request);
}
