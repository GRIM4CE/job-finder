import { describe, expect, test } from "vitest";
import { markedWordsOf } from "../bold-spans.ts";

// The words each span covers.
function markedIn(text: string): string[] {
  const { words, spans } = markedWordsOf(text);
  return spans.map(({ start, end }) => words.slice(start, end));
}

describe("markedWordsOf", () => {
  test("takes out the marks and counts each span in the plain words", () => {
    expect(
      markedWordsOf("keeps **page weight** low for **AI tools** too"),
    ).toEqual({
      words: "keeps page weight low for AI tools too",
      spans: [
        { start: 6, end: 17 },
        { start: 26, end: 34 },
      ],
    });
  });

  test("reads marks that stand at both ends and against each other", () => {
    const text = "**mentors** the **team**, **then****rests**";

    expect(markedWordsOf(text).words).toBe("mentors the team, thenrests");
    expect(markedIn(text)).toEqual(["mentors", "team", "then", "rests"]);
  });

  test.each([
    "uses ** once",
    "ends in **",
    "one **\nline** and another",
    "no marks at all",
    "a * single * star",
  ])("leaves %j as written", (text) => {
    expect(markedWordsOf(text)).toEqual({ words: text, spans: [] });
  });

  test("leaves a mark with no partner beside a pair", () => {
    const text = "**builds** screens ** fast";

    expect(markedWordsOf(text).words).toBe("builds screens ** fast");
    expect(markedIn(text)).toEqual(["builds"]);
  });
});
