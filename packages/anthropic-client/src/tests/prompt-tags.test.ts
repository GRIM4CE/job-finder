import { describe, expect, test } from "vitest";
import { neutralizeTags } from "../prompt-tags.ts";

describe("neutralizeTags", () => {
  test("replaces the < of opening and closing tags of one name, in any case and spacing", () => {
    const text = "<listing> </listing> < / LISTING> <listings";
    expect(neutralizeTags(text, ["listing"])).toBe(
      "&lt;listing> &lt;/listing> &lt; / LISTING> &lt;listings",
    );
  });

  test("leaves another tag and a lone < as they are", () => {
    const text = "<b>bold</b> 3 < 4 and a <";
    expect(neutralizeTags(text, ["listing"])).toBe(text);
  });

  test("replaces the < of the tags of two names and leaves other tags alone", () => {
    const text = "<profile>a</profile><posting>b</posting><other>c</other>";
    expect(neutralizeTags(text, ["profile", "posting"])).toBe(
      "&lt;profile>a&lt;/profile>&lt;posting>b&lt;/posting><other>c</other>",
    );
  });
});
