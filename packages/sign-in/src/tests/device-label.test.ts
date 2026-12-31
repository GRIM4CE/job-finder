import { describe, expect, test } from "vitest";
import { deviceLabel } from "../device-label.ts";

const USER_AGENTS = {
  iPhone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  iPad: "Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  Mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  Android:
    "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  Windows:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Linux:
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

describe("deviceLabel", () => {
  test.each(Object.entries(USER_AGENTS))(
    "returns %s for a typical User-Agent of that platform",
    (label, userAgent) => {
      expect(deviceLabel(userAgent)).toBe(label);
    },
  );

  test("returns the first platform in the list when the string names two", () => {
    expect(deviceLabel("Mozilla/5.0 (iPad; Macintosh)")).toBe("iPad");
    expect(deviceLabel("Mozilla/5.0 (Macintosh; Linux)")).toBe("Mac");
  });

  test("returns Passkey for an unknown string", () => {
    expect(deviceLabel("curl/8.7.1")).toBe("Passkey");
    expect(deviceLabel("")).toBe("Passkey");
  });

  test("returns Passkey for a missing header", () => {
    expect(deviceLabel(undefined)).toBe("Passkey");
    expect(deviceLabel(null)).toBe("Passkey");
  });
});
