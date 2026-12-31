import { insertPasskey } from "@job-finder/database/passkey-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import type { Database } from "@job-finder/database/database-connection";
import { storeChallenge } from "@job-finder/sign-in/webauthn-challenge";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
  type MockInstance,
} from "vitest";
import { respondToSignInVerification } from "../passkey-sign-in";

const SITE_ORIGIN = "http://localhost:3000";
const CREDENTIAL_ID = "credential-one";
const CHALLENGE = "stored-challenge-value";
const BAD_REQUEST = 400;
const SHARED_DATABASE_KEY = Symbol.for("job-finder.shared-database");

let database: Database;
let consoleError: MockInstance<(...data: unknown[]) => void>;

function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function refusedBody(): string {
  return JSON.stringify({
    id: CREDENTIAL_ID,
    rawId: CREDENTIAL_ID,
    type: "public-key",
    clientExtensionResults: {},
    response: {
      clientDataJSON: encode({
        type: "webauthn.create",
        challenge: CHALLENGE,
        origin: SITE_ORIGIN,
      }),
      authenticatorData: "",
      signature: "",
    },
  });
}

beforeEach(() => {
  database = openTestDatabase();
  (globalThis as Record<symbol, unknown>)[SHARED_DATABASE_KEY] = database;
  vi.stubEnv("APP_ORIGIN", SITE_ORIGIN);
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  consoleError.mockRestore();
  vi.unstubAllEnvs();
  Reflect.deleteProperty(globalThis, SHARED_DATABASE_KEY);
  database.close();
});

describe("respondToSignInVerification", () => {
  test("answers as before and logs one line when the library refuses the body", async () => {
    insertPasskey(database, {
      credentialId: CREDENTIAL_ID,
      publicKey: new Uint8Array([1, 2, 3]),
      signCount: 0,
      transports: ["internal"],
      name: "Mac",
      createdAt: "2026-12-09T21:40:26.000Z",
    });
    storeChallenge(database, CHALLENGE, "sign_in");

    const response = await respondToSignInVerification(
      new Request(`${SITE_ORIGIN}/api/sign-in/verify`, {
        method: "POST",
        headers: { origin: SITE_ORIGIN },
        body: refusedBody(),
      }),
    );

    expect(response.status).toBe(BAD_REQUEST);
    expect(consoleError).toHaveBeenCalledTimes(1);
    const [line] = consoleError.mock.calls[0] as [string];
    expect(line.startsWith("A passkey sign-in was refused: ")).toBe(true);
    expect(line).not.toContain(CHALLENGE);
  });
});
