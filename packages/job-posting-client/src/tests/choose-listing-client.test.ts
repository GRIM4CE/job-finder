import { describe, expect, test } from "vitest";
import { chooseListingClient } from "../choose-listing-client.ts";

describe("chooseListingClient", () => {
  test("builds the fake client for fake, which answers from the fixtures", async () => {
    const client = chooseListingClient({ LISTING_CLIENT: "fake" });

    await expect(
      client.fetchListing("https://builtin.com/job/product-engineer/9100003"),
    ).resolves.toMatchObject({ kind: "page" });
  });

  test("builds a client for real or unset, and throws for another value", () => {
    expect(chooseListingClient({})).toHaveProperty("fetchListing");
    expect(chooseListingClient({ LISTING_CLIENT: "real" })).toHaveProperty(
      "fetchListing",
    );
    expect(() => chooseListingClient({ LISTING_CLIENT: "x" })).toThrow(
      /LISTING_CLIENT/,
    );
  });
});
