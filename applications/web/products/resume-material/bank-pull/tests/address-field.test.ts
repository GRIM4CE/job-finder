import { describe, expect, it } from "vitest";
import { readAddressField } from "../address-field.ts";

describe("readAddressField", () => {
  it("trims an https address and takes it", () => {
    expect(readAddressField("  https://example.com/resume.json\n")).toEqual({
      isRefused: false,
      address: "https://example.com/resume.json",
    });
  });

  it.each([
    ["an http address", "http://example.com/resume.json"],
    ["nothing", ""],
    ["spaces", "   "],
    ["a bare host", "example.com/resume.json"],
    ["words", "not an address"],
    ["another scheme", "ftp://example.com/resume.json"],
  ])("refuses %s", (_name, value) => {
    expect(readAddressField(value)).toEqual({ isRefused: true });
  });
});
