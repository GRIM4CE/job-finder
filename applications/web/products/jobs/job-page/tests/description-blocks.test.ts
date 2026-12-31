import { describe, expect, test } from "vitest";
import { descriptionBlocksOf } from "../description-blocks";

const SIXTY = "A".repeat(60);
const FIFTY_NINE = "A".repeat(59);

describe("descriptionBlocksOf", () => {
  test("returns nothing for an empty text and for blank lines only", () => {
    expect(descriptionBlocksOf("")).toEqual([]);
    expect(descriptionBlocksOf("\n  \n\t\n")).toEqual([]);
  });

  test("turns lines that start with a dash and a space, in a row, into one list without the mark", () => {
    expect(descriptionBlocksOf("- React and TypeScript.\n- Postgres.")).toEqual(
      [{ kind: "list", items: ["React and TypeScript.", "Postgres."] }],
    );
  });

  test("makes one list of dash lines that only blank lines separate, and two of lines that another line separates", () => {
    expect(descriptionBlocksOf("- a\n\n- b\nWhat we offer\n- c")).toEqual([
      { kind: "list", items: ["a", "b"] },
      { kind: "heading", text: "What we offer" },
      { kind: "list", items: ["c"] },
    ]);
  });

  test("keeps a short dash line in the list and not as a heading", () => {
    expect(descriptionBlocksOf("- Go")).toEqual([
      { kind: "list", items: ["Go"] },
    ]);
  });

  test("does not take a dash with no space after it, or a lone dash, for a list item", () => {
    expect(descriptionBlocksOf("-5 years\n-")).toEqual([
      { kind: "heading", text: "-5 years" },
      { kind: "heading", text: "-" },
    ]);
  });

  test("turns a line under 60 characters that does not end in a period into a heading", () => {
    expect(descriptionBlocksOf(`About the role\n${FIFTY_NINE}`)).toEqual([
      { kind: "heading", text: "About the role" },
      { kind: "heading", text: FIFTY_NINE },
    ]);
  });

  test("turns a line of exactly 60 characters into a paragraph", () => {
    expect(descriptionBlocksOf(SIXTY)).toEqual([
      { kind: "paragraph", text: SIXTY },
    ]);
  });

  test("turns a short line that ends in a period into a paragraph", () => {
    expect(descriptionBlocksOf("We are small.")).toEqual([
      { kind: "paragraph", text: "We are small." },
    ]);
  });

  test("keeps the order of the text, drops blank lines and trims each line", () => {
    const text = [
      "About us",
      "",
      `  ${SIXTY} `,
      "- one",
      "\r",
      "- two",
      "Closing line without a period but long enough to be a paragraph, surely.",
    ].join("\n");

    expect(descriptionBlocksOf(text)).toEqual([
      { kind: "heading", text: "About us" },
      { kind: "paragraph", text: SIXTY },
      { kind: "list", items: ["one", "two"] },
      {
        kind: "paragraph",
        text: "Closing line without a period but long enough to be a paragraph, surely.",
      },
    ]);
  });

  test("reads Windows and old Mac line breaks", () => {
    expect(descriptionBlocksOf("One\r\nTwo\rThree")).toEqual([
      { kind: "heading", text: "One" },
      { kind: "heading", text: "Two" },
      { kind: "heading", text: "Three" },
    ]);
  });

  test("leaves markup as the plain characters it is", () => {
    expect(
      descriptionBlocksOf('<script>alert(1)</script>\n- <a href="x">y</a>'),
    ).toEqual([
      { kind: "heading", text: "<script>alert(1)</script>" },
      { kind: "list", items: ['<a href="x">y</a>'] },
    ]);
  });
});
