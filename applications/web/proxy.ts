import {
  isOwnerRequest,
  readOwnerLoginSettings,
} from "@job-finder/sign-in/owner-login";
import {
  requireSession,
  SESSION_COOKIE_ATTRIBUTES,
  SESSION_COOKIE_NAME,
} from "@job-finder/sign-in/session";
import { getSharedDatabase } from "@job-finder/database/database-connection";
import { type NextRequest, NextResponse } from "next/server";
import { BLOCKED_PAGE_HTML } from "./blocked-page.ts";

const LOGIN_HEADER = "Tailscale-User-Login";
const FORBIDDEN = 403;
const NEXT_FILES = "/_next/";
const PAGE_REQUEST_METHOD = "GET";

// A page cannot set a cookie while it renders, so the cookie slides here. Only
// GETs: a server action or route handler sets it itself, and signing out must
// not have its cleared cookie set again.
function refreshSessionCookie(
  request: NextRequest,
  response: NextResponse,
): void {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (
    token === undefined ||
    request.method !== PAGE_REQUEST_METHOD ||
    request.nextUrl.pathname.startsWith(NEXT_FILES)
  ) {
    return;
  }
  if (requireSession(getSharedDatabase(process.env), token) !== undefined) {
    response.cookies.set(SESSION_COOKIE_NAME, token, SESSION_COOKIE_ATTRIBUTES);
  }
}

export function proxy(request: NextRequest): NextResponse {
  const settings = readOwnerLoginSettings(process.env);
  if (isOwnerRequest(request.headers.get(LOGIN_HEADER), settings)) {
    const response = NextResponse.next();
    refreshSessionCookie(request, response);
    return response;
  }
  return new NextResponse(BLOCKED_PAGE_HTML, {
    status: FORBIDDEN,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
