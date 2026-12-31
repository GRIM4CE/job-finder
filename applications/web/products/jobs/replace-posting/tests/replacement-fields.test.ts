import { describe, expect, test } from "vitest";
import { readLinkField, readReplacementFields } from "../replacement-fields";

const EMPTY_LINE = "Fill in the title, the company and the description.";
const LIMIT = 100_000;

const FILLED = {
  title: "Frontend Engineer",
  company: "Northwind Labs",
  description: "Build the editor.",
};

function read(fields: Partial<typeof FILLED>) {
  const formData = new FormData();
  for (const [name, value] of Object.entries({ ...FILLED, ...fields })) {
    formData.set(name, value);
  }
  return readReplacementFields(formData);
}

describe("readReplacementFields", () => {
  test("takes three filled fields, trimmed, with line breaks as one character", () => {
    const { fields, refusal } = read({
      title: "  Frontend Engineer ",
      company: "Northwind Labs\t",
      description: "\r\nBuild the editor.\r\nKeep it fast.\r\n",
    });
    expect(refusal).toBeUndefined();
    expect(fields).toEqual({
      title: "Frontend Engineer",
      company: "Northwind Labs",
      description: "Build the editor.\nKeep it fast.",
    });
  });

  test.each(["title", "company", "description"] as const)(
    "refuses an empty %s, and keeps what was typed",
    (name) => {
      const { typed, refusal } = read({ [name]: "  " });
      expect(refusal).toEqual({ message: EMPTY_LINE, faulty: [name] });
      expect(typed).toEqual({ ...FILLED, [name]: "  " });
    },
  );

  test("refuses a form with no fields at all", () => {
    expect(readReplacementFields(new FormData()).refusal).toEqual({
      message: EMPTY_LINE,
      faulty: ["title", "company", "description"],
    });
  });

  test("takes a description of 100,000 characters and no more", () => {
    expect(read({ description: "a".repeat(LIMIT) }).refusal).toBeUndefined();
    const { typed, refusal } = read({ description: "a".repeat(LIMIT + 1) });
    expect(refusal).toEqual({
      message: "The description is over 100,000 characters.",
      faulty: ["description"],
    });
    expect(typed.description).toHaveLength(LIMIT + 1);
  });

  test("counts after trimming and after a line break is one character", () => {
    const lines = "a\r\n".repeat(LIMIT / 2);
    expect(read({ description: `  ${lines}  ` }).refusal).toBeUndefined();
  });

  test("asks for the empty field first when the description is also too long", () => {
    expect(
      read({ title: "", description: "a".repeat(LIMIT + 1) }).refusal,
    ).toEqual({ message: EMPTY_LINE, faulty: ["title"] });
  });
});

function readLinkTyped(typed: string) {
  const formData = new FormData();
  formData.set("link", typed);
  return readLinkField(formData);
}

describe("readLinkField", () => {
  test.each([
    [
      "https://careers.example.com/jobs/7",
      "https://careers.example.com/jobs/7",
    ],
    [
      "  https://careers.example.com/a?b=1\n",
      "https://careers.example.com/a?b=1",
    ],
    ["HTTPS://Careers.Example.com", "https://careers.example.com/"],
    // The fetch refuses these two, so they end as a link that failed.
    [
      "https://name@careers.example.com/jobs/7",
      "https://name@careers.example.com/jobs/7",
    ],
    [
      "https://:secret@careers.example.com/jobs/7",
      "https://:secret@careers.example.com/jobs/7",
    ],
  ])("takes the https address %j", (typed, link) => {
    expect(readLinkTyped(typed)).toEqual({ typed, link });
  });

  test.each([
    "http://careers.example.com/jobs/7",
    "careers.example.com/jobs/7",
    "a job I saw",
    "",
    "   ",
    "ftp://careers.example.com/jobs/7",
    "javascript:alert(1)",
    "https://",
  ])("refuses %j, and keeps it as typed", (typed) => {
    expect(readLinkTyped(typed)).toEqual({ typed, link: undefined });
  });

  test("refuses a form with no field", () => {
    expect(readLinkField(new FormData()).link).toBeUndefined();
  });
});
