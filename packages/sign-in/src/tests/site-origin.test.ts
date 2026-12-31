import { describe, expect, test } from "vitest";
import {
  isSiteOrigin,
  relyingPartyId,
  validateSiteOriginSettings,
} from "../site-origin.ts";

const APP_ORIGIN = "http://localhost:3000";

describe("isSiteOrigin", () => {
  test("passes for an Origin equal to APP_ORIGIN", () => {
    expect(isSiteOrigin(APP_ORIGIN, APP_ORIGIN)).toBe(true);
  });

  test("fails for a different origin", () => {
    expect(isSiteOrigin("https://another-site.example", APP_ORIGIN)).toBe(
      false,
    );
    expect(isSiteOrigin("http://localhost:3001", APP_ORIGIN)).toBe(false);
    expect(isSiteOrigin("https://localhost:3000", APP_ORIGIN)).toBe(false);
    expect(isSiteOrigin(`${APP_ORIGIN}/`, APP_ORIGIN)).toBe(false);
  });

  test("fails for a missing header", () => {
    expect(isSiteOrigin(undefined, APP_ORIGIN)).toBe(false);
    expect(isSiteOrigin(null, APP_ORIGIN)).toBe(false);
    expect(isSiteOrigin("", APP_ORIGIN)).toBe(false);
  });

  test("fails when APP_ORIGIN is empty", () => {
    expect(isSiteOrigin("", "")).toBe(false);
  });
});

describe("validateSiteOriginSettings", () => {
  test("throws an error naming APP_ORIGIN when it is missing", () => {
    expect(() => validateSiteOriginSettings({})).toThrow(/APP_ORIGIN/);
  });

  test("throws an error naming APP_ORIGIN when it is empty", () => {
    expect(() => validateSiteOriginSettings({ APP_ORIGIN: "" })).toThrow(
      /APP_ORIGIN/,
    );
    expect(() => validateSiteOriginSettings({ APP_ORIGIN: " " })).toThrow(
      /APP_ORIGIN/,
    );
  });

  test("throws an error naming APP_ORIGIN when it is not a bare origin", () => {
    for (const value of [
      "localhost:3000",
      `${APP_ORIGIN}/`,
      `${APP_ORIGIN}/app`,
    ]) {
      expect(() => validateSiteOriginSettings({ APP_ORIGIN: value })).toThrow(
        /APP_ORIGIN/,
      );
    }
  });

  test("returns the origin when it is set", () => {
    expect(validateSiteOriginSettings({ APP_ORIGIN })).toEqual({
      siteOrigin: APP_ORIGIN,
    });
  });
});

describe("relyingPartyId", () => {
  test("is the host name of the origin, without the port", () => {
    expect(relyingPartyId(APP_ORIGIN)).toBe("localhost");
  });
});
