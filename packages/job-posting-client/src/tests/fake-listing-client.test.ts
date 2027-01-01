import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { createFakeListingClient } from "../fake-listing-client.ts";

const BUILT_IN_ADDRESS = "https://builtin.com/job/product-engineer/9100003";
const LINKEDIN_ADDRESS = "https://www.linkedin.com/jobs/view/9000000001/";

function folderWith(table: unknown, pages: Record<string, string> = {}) {
  const folder = mkdtempSync(path.join(tmpdir(), "listing-fixtures-"));
  writeFileSync(path.join(folder, "listings.json"), JSON.stringify(table));
  for (const [name, html] of Object.entries(pages)) {
    writeFileSync(path.join(folder, name), html);
  }
  return folder;
}

describe("the fake listing client", () => {
  test("answers an address of the real table with its page", async () => {
    const client = createFakeListingClient();

    for (const address of [BUILT_IN_ADDRESS, LINKEDIN_ADDRESS]) {
      const result = await client.fetchListing(address);

      expect(result.kind).toBe("page");
    }
  });

  test("answers gone and refused entries", async () => {
    const client = createFakeListingClient(
      folderWith({ "a:gone": { gone: true }, "a:refused": { refused: true } }),
    );

    await expect(client.fetchListing("a:gone")).resolves.toEqual({
      kind: "gone",
    });
    await expect(client.fetchListing("a:refused")).resolves.toEqual({
      kind: "refused",
      reason: "The site answered 503.",
      retryAfter: undefined,
      status: 503,
      answerBytes: 0,
    });
  });

  test("throws an error naming an address the table does not list", async () => {
    const client = createFakeListingClient(folderWith({}));

    await expect(client.fetchListing("a:unknown")).rejects.toThrow(/a:unknown/);
  });

  test("throws for an entry that is none of page, gone or refused", async () => {
    const client = createFakeListingClient(folderWith({ "a:odd": {} }));

    await expect(client.fetchListing("a:odd")).rejects.toThrow(/a:odd/);
  });
});
