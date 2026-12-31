import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";
import { type RoleFacts, roleCardOf } from "../role-choices";
import { RoleListsProvider } from "../role-lists";
import { SuggestedRolesCard } from "../suggested-roles-card";

vi.mock("../dismiss-role-action", () => ({ dismissSuggestedRole: vi.fn() }));
vi.mock("../retry-suggestions-action", () => ({ retrySuggestions: vi.fn() }));

const PRODUCT = { name: "Product engineer", why: "You shipped a product." };
const GROWTH = { name: "Growth engineer", why: "You ran experiments." };
const AI = { name: "AI engineer", why: "You built with models." };

function factsOf(parts: Partial<RoleFacts> = {}): RoleFacts {
  return {
    hasBank: true,
    hasPicks: true,
    suggested: [PRODUCT, GROWTH, AI],
    dismissed: [],
    isTaskOpen: false,
    ...parts,
  };
}

const MANY_ENTRIES = Array.from(
  { length: 20 },
  (_, index) => `Role ${String(index + 1)}`,
);

function markupOf(
  facts: RoleFacts,
  savedWanted: readonly string[] = [],
): string {
  const children = createElement(SuggestedRolesCard, { facts, className: "" });
  return renderToStaticMarkup(
    createElement(RoleListsProvider, {
      savedWanted,
      savedRuledOut: [],
      children,
    }),
  );
}

// The tags of the buttons with these words, as they are first drawn.
function buttonsOf(markup: string, words: string): string[] {
  return [...markup.matchAll(/(<button[^>]*>)([^<]*)<\/button>/g)]
    .filter(([, , text]) => text === words)
    .map(([, tag]) => tag);
}

describe("what the Suggested roles card shows", () => {
  test("lists the suggestions, the best fit first", () => {
    expect(roleCardOf(factsOf(), [])).toEqual({
      kind: "roles",
      roles: [PRODUCT, GROWTH, AI],
    });
  });

  test("leaves out the added, ruled-out and dismissed in any letter case", () => {
    const facts = factsOf({ dismissed: ["ai ENGINEER"] });

    expect(roleCardOf(facts, ["PRODUCT engineer"])).toEqual({
      kind: "roles",
      roles: [GROWTH],
    });
  });

  test("is not there once the form's entries take out the last one", () => {
    const facts = factsOf({ dismissed: ["AI engineer"] });
    const inForm = ["product ENGINEER", "GROWTH engineer"];

    expect(roleCardOf(facts, inForm)).toEqual({ kind: "absent" });
  });

  test.each([
    ["no bank copy", { hasBank: false }],
    ["no picks", { hasPicks: false }],
  ])("is not there with %s", (_what, parts) => {
    expect(roleCardOf(factsOf(parts), [])).toEqual({ kind: "absent" });
    expect(markupOf(factsOf(parts))).toBe("");
  });

  test("says it is looking, with no Retry, while the task is open", () => {
    const facts = factsOf({ suggested: [], isTaskOpen: true });

    const markup = markupOf(facts);

    expect(roleCardOf(facts, [])).toEqual({ kind: "looking" });
    expect(markup).toContain("Looking for roles in your resume.");
    expect(buttonsOf(markup, "Retry")).toEqual([]);
  });

  test("says roles could not be suggested, with Retry, with no task open", () => {
    const facts = factsOf({ suggested: [] });

    const markup = markupOf(facts);

    expect(roleCardOf(facts, [])).toEqual({ kind: "failed" });
    expect(markup).toContain("Roles could not be suggested.");
    expect(buttonsOf(markup, "Retry")).toEqual([
      expect.stringContaining('type="button"'),
    ]);
  });
});

describe("the role lines as first drawn", () => {
  test("has no role open", () => {
    const markup = markupOf(factsOf());

    expect(markup.match(/aria-expanded="false"/g)).toHaveLength(3);
    expect(markup).not.toContain('aria-expanded="true"');
    expect(markup.match(/ hidden=""/g)).toHaveLength(3);
  });

  test.each([
    ["19 entries", MANY_ENTRIES.slice(1), false],
    ["20 entries", MANY_ENTRIES, true],
  ])("turns Add off only at the limit: %s in Want", (_what, wanted, isOff) => {
    const buttons = buttonsOf(markupOf(factsOf(), wanted), "Add");

    expect(buttons).toHaveLength(3);
    expect(buttons.map((tag) => tag.includes('disabled=""'))).toEqual([
      isOff,
      isOff,
      isOff,
    ]);
  });
});
