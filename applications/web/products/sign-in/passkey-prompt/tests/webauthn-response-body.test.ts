import { describe, expect, test } from "vitest";
import { readWebauthnResponse } from "../webauthn-response-body";

function encodeClientData(clientData: unknown): string {
  return Buffer.from(JSON.stringify(clientData)).toString("base64url");
}

function requestWith(body: unknown): Request {
  return new Request("http://localhost/signin/verification", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function bodyWith(
  clientData: unknown,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: "credential-id",
    response: { clientDataJSON: encodeClientData(clientData) },
    ...overrides,
  };
}

describe("readWebauthnResponse", () => {
  test("returns the body and the challenge it signed", async () => {
    const body = bodyWith({ challenge: "abc", type: "webauthn.get" });

    const read = await readWebauthnResponse(requestWith(body));

    expect(read).toEqual({ body, challenge: "abc" });
  });

  test.each([
    ["an object", { nested: "x" }],
    ["a list", ["abc"]],
    ["a number", 7],
    ["null", null],
    ["missing", undefined],
  ])("rejects a challenge that is %s", async (_name, challenge) => {
    const read = await readWebauthnResponse(
      requestWith(bodyWith({ challenge })),
    );

    expect(read).toBeUndefined();
  });

  test.each([
    ["a number", 7],
    ["an object", { value: "x" }],
    ["null", null],
    ["missing", undefined],
  ])("rejects an id that is %s", async (_name, id) => {
    const read = await readWebauthnResponse(
      requestWith(bodyWith({ challenge: "abc" }, { id })),
    );

    expect(read).toBeUndefined();
  });

  test.each([
    ["no response", { id: "credential-id" }],
    ["a response that is not an object", { id: "credential-id", response: 1 }],
    [
      "client data that is not a string",
      { id: "credential-id", response: { clientDataJSON: { challenge: "a" } } },
    ],
    [
      "client data that is not base64url JSON",
      { id: "credential-id", response: { clientDataJSON: "%%%" } },
    ],
    ["a body that is not an object", "text"],
    ["a null body", null],
  ])("rejects %s", async (_name, body) => {
    const read = await readWebauthnResponse(requestWith(body));

    expect(read).toBeUndefined();
  });

  test("rejects a body that is not JSON", async () => {
    const request = new Request("http://localhost/signin/verification", {
      method: "POST",
      body: "not json",
    });

    expect(await readWebauthnResponse(request)).toBeUndefined();
  });
});
