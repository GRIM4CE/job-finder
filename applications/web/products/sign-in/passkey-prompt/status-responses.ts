import {
  SESSION_COOKIE_ATTRIBUTES,
  SESSION_COOKIE_NAME,
} from "@job-finder/sign-in/session";
import { NextResponse } from "next/server";

const FORBIDDEN = 403;
const BAD_REQUEST = 400;

const NO_STORE = { "Cache-Control": "no-store" };

export function noStoreJson(body: unknown): NextResponse {
  return NextResponse.json(body, { headers: NO_STORE });
}

export function forbiddenResponse(): Response {
  return new Response(null, { status: FORBIDDEN, headers: NO_STORE });
}

export function failedResponse(): Response {
  return new Response(null, { status: BAD_REQUEST, headers: NO_STORE });
}

export function sessionStartedResponse(token: string): NextResponse {
  const response = noStoreJson({ isSessionStarted: true });
  response.cookies.set(SESSION_COOKIE_NAME, token, SESSION_COOKIE_ATTRIBUTES);
  return response;
}
