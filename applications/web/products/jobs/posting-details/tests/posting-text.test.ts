import { describe, expect, test } from "vitest";
import {
  companyLineText,
  postingLinkName,
  postingLinkText,
  postingTimeRow,
  postingTimeText,
  shownIndustry,
} from "../posting-text";

describe("postingLinkName", () => {
  test("names the job's title and company, and says it opens in a new tab", () => {
    expect(postingLinkName("Design Engineer", "Northwind Labs")).toBe(
      "Posting link: Design Engineer at Northwind Labs (opens in a new tab)",
    );
  });
});

describe("the link of a posting", () => {
  test.each([
    ["from an alert", null, "Posting link"],
    ["from Himalayas", "himalayas" as const, "View on Himalayas"],
    ["from Hacker News", "hacker_news" as const, "View on Hacker News"],
    [
      "from a company's board",
      "company_board" as const,
      "View on company site",
    ],
    ["whose link the owner gave", null, "Posting link"],
  ])("reads and is named for a posting %s", (_which, linkBoard, words) => {
    expect(postingLinkText(linkBoard)).toBe(words);
    expect(
      postingLinkName("Design Engineer", "Northwind Labs", linkBoard),
    ).toBe(`${words}: Design Engineer at Northwind Labs (opens in a new tab)`);
  });
});

describe("companyLineText", () => {
  test("joins the company and the location with a comma", () => {
    expect(companyLineText("Northwind Labs", "Remote")).toBe(
      "Northwind Labs, Remote",
    );
  });

  test.each([null, ""])(
    "says the location is not stated for %j",
    (location) => {
      expect(companyLineText("Halcyon Health", location)).toBe(
        "Halcyon Health, Location not stated",
      );
    },
  );
});

describe("companyLineText, with an industry", () => {
  test("puts the industry between the company and the location", () => {
    expect(
      companyLineText("Quillfeather", "Remote, United States", "Software"),
    ).toBe("Quillfeather, Software, Remote, United States");
  });

  test("keeps the location fallback after the industry", () => {
    expect(companyLineText("Larkspur", null, "Education")).toBe(
      "Larkspur, Education, Location not stated",
    );
  });

  test.each([null, "", undefined])(
    "leaves out an industry of %j",
    (industry) => {
      expect(companyLineText("Northwind Labs", "Remote", industry)).toBe(
        "Northwind Labs, Remote",
      );
    },
  );
});

describe("companyLineText without a location", () => {
  test("names the company alone, even with an industry", () => {
    expect(companyLineText("Northwind Labs", undefined, "Software")).toBe(
      "Northwind Labs",
    );
  });
});

describe("shownIndustry", () => {
  const LABEL = "Telehealth platform";
  const INDUSTRY = "Information Services";

  test.each([
    ["the label, over the page's industry", LABEL, INDUSTRY, false, LABEL],
    ["the label, when the page gives none", LABEL, null, false, LABEL],
    ["an agency's label", LABEL, INDUSTRY, true, LABEL],
    ["the page's industry with no label", null, INDUSTRY, false, INDUSTRY],
    ["nothing with no label and no industry", null, null, false, undefined],
    ["nothing for an agency with no label", null, INDUSTRY, true, undefined],
  ])("gives %s", (_which, label, industry, isAgency, shown) => {
    expect(shownIndustry(label, industry, isAgency)).toBe(shown);
  });

  test.each([null, ""])("treats a label of %j as none", (label) => {
    expect(shownIndustry(label, INDUSTRY, false)).toBe(INDUSTRY);
    expect(shownIndustry(label, null, false)).toBeUndefined();
    expect(shownIndustry(label, INDUSTRY, true)).toBeUndefined();
  });
});

describe("postingTimeRow", () => {
  const NOW = new Date("2026-12-12T12:00:00.000Z");

  test("names Posted, with the time alone, once the listing gave one", () => {
    expect(
      postingTimeRow(
        {
          first_seen_at: "2026-12-10T08:00:00.000Z",
          posted_at: "2026-12-12T07:00:00.000Z",
        },
        NOW,
        "UTC",
      ),
    ).toEqual({ name: "Posted", text: "5 h ago" });
  });

  test("names Seen, with the time the alert came, when it gave none", () => {
    expect(
      postingTimeRow(
        { first_seen_at: "2026-12-10T08:00:00.000Z", posted_at: null },
        NOW,
        "UTC",
      ),
    ).toEqual({ name: "Seen", text: "Dec 10" });
  });
});

describe("postingTimeText", () => {
  const NOW = new Date("2026-12-12T12:00:00.000Z");

  test("reads Posted with the posted time when the listing gave one", () => {
    expect(
      postingTimeText(
        {
          first_seen_at: "2026-12-10T08:00:00.000Z",
          posted_at: "2026-12-12T11:30:00.000Z",
        },
        NOW,
        "UTC",
      ),
    ).toBe("Posted 30 min ago");
  });

  test("reads Seen with the time the alert came when it gave none", () => {
    expect(
      postingTimeText(
        { first_seen_at: "2026-12-10T08:00:00.000Z", posted_at: null },
        NOW,
        "UTC",
      ),
    ).toBe("Seen Dec 10");
  });
});
