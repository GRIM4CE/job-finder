import { describe, expect, it } from "vitest";
import {
  findTaskKinds,
  isListed,
  linkTargets,
  pageProblems,
} from "../check-code-maps.ts";

const PAGE = [
  "| `poll_mail` | [`poll-mail-handler.ts`](poll-mail-handler.ts) |",
  "| `/` | [`(signed-in)/page.tsx`](<(signed-in)/page.tsx>) |",
  "See [the design](../../documentation/architecture-slice.html).",
  "And [GitHub](https://github.com) and [a heading](#tasks).",
].join("\n");

const everythingExists = (): boolean => true;

describe("isListed", () => {
  it.each([
    ["a name in code format", "poll_mail"],
    ["a file linked to", "poll-mail-handler.ts"],
    ["a file linked to in angle brackets", "(signed-in)/page.tsx"],
  ])("finds %s", (_kind, item) => {
    expect(isListed(PAGE, item)).toBe(true);
  });

  it("does not take a name that only appears in plain text", () => {
    expect(isListed("the poll_mail task", "poll_mail")).toBe(false);
  });
});

describe("linkTargets", () => {
  it("keeps relative links and drops web addresses and headings", () => {
    expect(linkTargets(PAGE)).toEqual([
      "poll-mail-handler.ts",
      "(signed-in)/page.tsx",
      "../../documentation/architecture-slice.html",
    ]);
  });
});

describe("pageProblems", () => {
  it("passes a page that lists everything", () => {
    expect(
      pageProblems(
        PAGE,
        ["poll-mail-handler.ts"],
        ["poll_mail"],
        everythingExists,
      ),
    ).toEqual([]);
  });

  it("reports a file and a name the page leaves out", () => {
    expect(
      pageProblems(PAGE, ["tick.ts"], ["score_posting"], everythingExists),
    ).toEqual([
      "does not list the file tick.ts",
      "does not name `score_posting`",
    ]);
  });

  it("reports a link to a file that is gone", () => {
    const page = "[`old.ts`](old.ts)";
    expect(pageProblems(page, [], [], () => false)).toEqual([
      "links to old.ts, which does not exist",
    ]);
  });
});

describe("findTaskKinds", () => {
  it("reads each task kind constant", () => {
    const source = [
      'export const POLL_MAIL_TASK_KIND = "poll_mail";',
      'export const READ_LISTING_TASK_KIND = "read_listing";',
      "export const MAIL_POLL_INTERVAL_MINUTES = 15;",
    ].join("\n");
    expect(findTaskKinds([source])).toEqual(["poll_mail", "read_listing"]);
  });
});
