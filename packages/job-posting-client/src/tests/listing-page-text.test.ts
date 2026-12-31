import { describe, expect, test } from "vitest";
import { listingPageText, PAGE_TEXT_LIMIT } from "../listing-page-text.ts";

describe("listingPageText", () => {
  test("starts with the title, then a blank line, then the body as plain text", () => {
    const html = `<!doctype html><html><head><title>  Platform Engineer |
      Kestrel Works </title></head><body><h1>Platform Engineer</h1><p>Build &amp; run things.</p><ul><li>Remote</li><li>Full time</li></ul></body></html>`;

    expect(listingPageText(html)).toBe(
      "Platform Engineer | Kestrel Works\n\nPlatform Engineer\nBuild & run things.\n- Remote\n- Full time",
    );
  });

  test("drops every script, style, noscript, template and svg element, wherever it sits", () => {
    const html = `<html><head><title>T</title><style>body{color:red}</style><script>var head = 1;</script></head>
      <body>
        <script>window.secret = "script text";</script>
        <noscript>Turn on scripts</noscript>
        <template><p>template text</p></template>
        <svg viewBox="0 0 1 1"><title>drawing title</title><text>svg text</text></svg>
        <div><style>.a{}</style>Kept <span><script>nested()</script>words</span></div>
      </body></html>`;

    const text = listingPageText(html);

    expect(text).toBe("T\n\nKept words");
    for (const dropped of [
      "secret",
      "Turn on scripts",
      "template text",
      "svg text",
      "drawing title",
      "color:red",
      "head = 1",
      "nested",
    ]) {
      expect(text).not.toContain(dropped);
    }
  });

  test("starts with the body when the page has no title", () => {
    expect(
      listingPageText("<html><body><p>Only a body.</p></body></html>"),
    ).toBe("Only a body.");
  });

  test("is the title alone when the body has no text", () => {
    expect(listingPageText("<title>Just a title</title>")).toBe("Just a title");
  });

  test("is empty for a page with nothing to read", () => {
    expect(listingPageText("")).toBe("");
  });

  test("cuts the text at 100,000 characters", () => {
    const html = `<title>T</title><body><p>${"word ".repeat(40_000)}</p></body>`;

    const text = listingPageText(html);

    expect(text).toHaveLength(PAGE_TEXT_LIMIT);
    expect(PAGE_TEXT_LIMIT).toBe(100_000);
    expect(text.startsWith("T\n\nword word")).toBe(true);
  });

  test("leaves text of exactly 100,000 characters whole", () => {
    const html = `<body><p>${"a".repeat(PAGE_TEXT_LIMIT)}</p></body>`;

    expect(listingPageText(html)).toBe("a".repeat(PAGE_TEXT_LIMIT));
  });

  test("never ends in half of a character that takes two code units", () => {
    const html = `<body><p>${"a".repeat(PAGE_TEXT_LIMIT - 1)}😀 and more</p></body>`;

    const text = listingPageText(html);

    expect(text).toBe("a".repeat(PAGE_TEXT_LIMIT - 1));
  });
});
