import { describe, expect, test } from "vitest";
import { htmlToText } from "../html-to-text.ts";

describe("htmlToText", () => {
  test("ends a line at br, p, div and headings, and starts each list item with a dash", () => {
    expect(
      htmlToText(
        "<h2>Role</h2><p>One</p><div>Two</div>Three<br>Four<ul><li>Five</li><li>Six</li></ul>",
      ),
    ).toBe("Role\nOne\nTwo\nThree\nFour\n- Five\n- Six");
  });

  test("drops other tags and keeps their text, and decodes entities", () => {
    expect(
      htmlToText("<b>Fish</b> &amp; <a href='/x'>chips</a> &lt;3 &#x41;"),
    ).toBe("Fish & chips <3 A");
  });

  test("collapses white space within a line, a source line break included", () => {
    expect(htmlToText("<p>  A \n  line here  </p>")).toBe("A line here");
  });

  test("turns a run of blank lines into one", () => {
    expect(htmlToText("One<br><br><br><br>Two")).toBe("One\n\nTwo");
  });

  test("leaves out the text of script and style, and runs nothing", () => {
    expect(htmlToText("A<script>alert(1)</script><style>p{}</style>B")).toBe(
      "AB",
    );
  });

  test("gives an empty text for no HTML", () => {
    expect(htmlToText("")).toBe("");
    expect(htmlToText("<p> </p>")).toBe("");
  });

  test("makes the issue's sample into lines, with the list not running into the text before it", () => {
    expect(
      htmlToText(
        "<b>About the role</b><br>Build tools.<ul><li>TypeScript</li><li>Node</li></ul>",
      ),
    ).toBe("About the role\nBuild tools.\n- TypeScript\n- Node");
  });

  test("gives one dash for a list item whose text is in a block", () => {
    expect(
      htmlToText("<ul><li><p>TypeScript</p></li><li><p>Node</p></li></ul>"),
    ).toBe("- TypeScript\n- Node");
    expect(htmlToText("<ul><li><div><h3>Head</h3>Body</div></li></ul>")).toBe(
      "- Head\nBody",
    );
  });

  test("makes no line of white space between tags", () => {
    expect(htmlToText("<ul>\n<li>A</li>\n<li>B</li>\n</ul>")).toBe("- A\n- B");
    expect(htmlToText("<div>\n  <p>A</p>\n  <p>B</p>\n</div>\n")).toBe("A\nB");
  });

  test("leaves an empty list item without a dash, and keeps one dash for a nested list", () => {
    expect(htmlToText("<ul><li></li><li> </li><li>A</li></ul>")).toBe("- A");
    expect(htmlToText("<ul><li>A<ul><li>B</li></ul></li><li>C</li></ul>")).toBe(
      "- A\n- B\n- C",
    );
  });

  test("keeps a real blank line from two br as one blank line, in a list too", () => {
    expect(htmlToText("<p>A</p><br><br><p>B</p>")).toBe("A\n\nB");
    expect(
      htmlToText("<ul>\n<li>A</li>\n</ul><br><br><ul><li>B</li></ul>"),
    ).toBe("- A\n\n- B");
  });
});
