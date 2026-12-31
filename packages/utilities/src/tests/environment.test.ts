import { describe, expect, it } from "vitest";
import { readClientChoice, readVariable } from "../environment.ts";

describe("readVariable", () => {
  it("returns the value without the white space around it", () => {
    expect(readVariable({ NAME: "  value\t\n" }, "NAME")).toBe("value");
  });

  it("keeps white space inside the value", () => {
    expect(readVariable({ NAME: " two words " }, "NAME")).toBe("two words");
  });

  it("returns empty text for a variable that is not set", () => {
    expect(readVariable({ OTHER: "value" }, "NAME")).toBe("");
  });

  it("returns empty text for a variable set to undefined", () => {
    expect(readVariable({ NAME: undefined }, "NAME")).toBe("");
  });

  it("returns empty text for a variable that holds only white space", () => {
    expect(readVariable({ NAME: " \t\n " }, "NAME")).toBe("");
  });
});

describe("readClientChoice", () => {
  it.each([
    ["is not set", {}],
    ["is empty", { CLIENT: "" }],
    ["holds only white space", { CLIENT: " \t\n " }],
    ["is real", { CLIENT: "real" }],
  ])("returns real when the variable %s", (_description, environment) => {
    expect(readClientChoice(environment, "CLIENT")).toBe("real");
  });

  it("returns fake for fake with white space around it", () => {
    expect(readClientChoice({ CLIENT: "  fake\n" }, "CLIENT")).toBe("fake");
  });

  it.each(["mock", "Fake"])(
    "throws with the variable's name and value for %s",
    (value) => {
      expect(() => readClientChoice({ CLIENT: value }, "CLIENT")).toThrow(
        `CLIENT must be real or fake, or left unset. It is "${value}".`,
      );
    },
  );
});
