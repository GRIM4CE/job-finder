import { describe, expect, test } from "vitest";
import {
  isOwnerLogin,
  isOwnerRequest,
  readOwnerLoginSettings,
  validateOwnerLoginSettings,
} from "../owner-login.ts";

const OWNER = "owner@example.com";
const OTHER = "someone-else@example.com";

describe("isOwnerLogin", () => {
  test("is true when the header equals the owner login", () => {
    expect(isOwnerLogin(OWNER, OWNER)).toBe(true);
  });

  test("is true when they differ only in letter case", () => {
    expect(isOwnerLogin("Owner@Example.COM", OWNER)).toBe(true);
    expect(isOwnerLogin(OWNER, "OWNER@EXAMPLE.COM")).toBe(true);
  });

  test("is true when they differ only in surrounding spaces", () => {
    expect(isOwnerLogin(`  ${OWNER}\t`, OWNER)).toBe(true);
    expect(isOwnerLogin(OWNER, ` ${OWNER} `)).toBe(true);
  });

  test("is false for a different login", () => {
    expect(isOwnerLogin(OTHER, OWNER)).toBe(false);
  });

  test("is false for an empty string", () => {
    expect(isOwnerLogin("", OWNER)).toBe(false);
    expect(isOwnerLogin("   ", OWNER)).toBe(false);
  });

  test("is false for a missing header", () => {
    expect(isOwnerLogin(undefined, OWNER)).toBe(false);
    expect(isOwnerLogin(null, OWNER)).toBe(false);
  });

  test("is false for an empty header even when the owner login is empty", () => {
    expect(isOwnerLogin("", "")).toBe(false);
    expect(isOwnerLogin(undefined, "  ")).toBe(false);
  });
});

describe("isOwnerRequest", () => {
  test("with DEV_ASSUME_OWNER_LOGIN set to true, is true for a missing header and for a different login", () => {
    const settings = readOwnerLoginSettings({
      OWNER_LOGIN: OWNER,
      DEV_ASSUME_OWNER_LOGIN: "true",
    });
    expect(isOwnerRequest(undefined, settings)).toBe(true);
    expect(isOwnerRequest(OTHER, settings)).toBe(true);
  });

  test("with DEV_ASSUME_OWNER_LOGIN unset, is false for a missing header and for a different login", () => {
    const settings = readOwnerLoginSettings({ OWNER_LOGIN: OWNER });
    expect(isOwnerRequest(undefined, settings)).toBe(false);
    expect(isOwnerRequest(OTHER, settings)).toBe(false);
  });

  test.each(["false", "TRUE", "True", "1", "yes", "", " true "])(
    "with DEV_ASSUME_OWNER_LOGIN set to %j, is false for a missing header and for a different login",
    (flag) => {
      const settings = readOwnerLoginSettings({
        OWNER_LOGIN: OWNER,
        DEV_ASSUME_OWNER_LOGIN: flag,
      });
      expect(isOwnerRequest(undefined, settings)).toBe(false);
      expect(isOwnerRequest(OTHER, settings)).toBe(false);
    },
  );

  test("with the flag set to true and NODE_ENV production, ignores the flag", () => {
    const settings = readOwnerLoginSettings({
      OWNER_LOGIN: OWNER,
      DEV_ASSUME_OWNER_LOGIN: "true",
      NODE_ENV: "production",
    });
    expect(settings.shouldAssumeOwnerLogin).toBe(false);
    expect(isOwnerRequest(undefined, settings)).toBe(false);
    expect(isOwnerRequest(OTHER, settings)).toBe(false);
    expect(isOwnerRequest(OWNER, settings)).toBe(true);
  });

  test("with the flag set to true and NODE_ENV test or development, honors the flag", () => {
    for (const nodeEnvironment of ["development", "test"]) {
      const settings = readOwnerLoginSettings({
        OWNER_LOGIN: OWNER,
        DEV_ASSUME_OWNER_LOGIN: "true",
        NODE_ENV: nodeEnvironment,
      });
      expect(isOwnerRequest(OTHER, settings)).toBe(true);
    }
  });

  test("without the flag, is still true for the owner's header", () => {
    const settings = readOwnerLoginSettings({ OWNER_LOGIN: OWNER });
    expect(isOwnerRequest(OWNER, settings)).toBe(true);
  });
});

describe("validateOwnerLoginSettings", () => {
  test("throws an error naming OWNER_LOGIN when it is missing", () => {
    expect(() => validateOwnerLoginSettings({})).toThrow(/OWNER_LOGIN/);
  });

  test("throws an error naming OWNER_LOGIN when it is empty", () => {
    expect(() => validateOwnerLoginSettings({ OWNER_LOGIN: "" })).toThrow(
      /OWNER_LOGIN/,
    );
  });

  test("throws an error naming OWNER_LOGIN when it is only spaces", () => {
    expect(() => validateOwnerLoginSettings({ OWNER_LOGIN: "   " })).toThrow(
      /OWNER_LOGIN/,
    );
  });

  test("throws an error naming DEV_ASSUME_OWNER_LOGIN when it is true and NODE_ENV is production", () => {
    expect(() =>
      validateOwnerLoginSettings({
        OWNER_LOGIN: OWNER,
        DEV_ASSUME_OWNER_LOGIN: "true",
        NODE_ENV: "production",
      }),
    ).toThrow(/DEV_ASSUME_OWNER_LOGIN/);
  });

  test("does not throw when DEV_ASSUME_OWNER_LOGIN is true and NODE_ENV is development", () => {
    expect(
      validateOwnerLoginSettings({
        OWNER_LOGIN: OWNER,
        DEV_ASSUME_OWNER_LOGIN: "true",
        NODE_ENV: "development",
      }),
    ).toEqual({ ownerLogin: OWNER, shouldAssumeOwnerLogin: true });
  });

  test("does not throw in production when the flag is not set", () => {
    expect(
      validateOwnerLoginSettings({
        OWNER_LOGIN: ` ${OWNER} `,
        NODE_ENV: "production",
      }),
    ).toEqual({ ownerLogin: OWNER, shouldAssumeOwnerLogin: false });
  });
});
