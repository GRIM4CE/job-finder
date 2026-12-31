import { describe, expect, it } from "vitest";
import { isWebAddress } from "../web-address.ts";

describe("isWebAddress", () => {
  it.each([
    ["an http address", "http://jobs.example.com/a"],
    ["an https address", "https://jobs.example.com/a"],
    ["an upper-case HTTPS address", "HTTPS://jobs.example.com/a"],
  ])("accepts %s", (_name, address) => {
    expect(isWebAddress(address)).toBe(true);
  });

  it.each([
    [
      "an address with a space in its host, which a browser keeps as %20 where Node refuses it, so the web app and the worker agree",
      "https://exa mple.com/a",
    ],
    ["a javascript: address", "javascript:alert(1)"],
    ["a relative path", "/jobs/a"],
    ["an address with no scheme", "jobs.example.com/a"],
    ["a scheme-relative address", "//jobs.example.com/a"],
    ["empty text", ""],
    ["null", null],
  ])("refuses %s", (_name, address) => {
    expect(isWebAddress(address)).toBe(false);
  });
});
