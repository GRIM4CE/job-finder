import { describe, expect, it } from "vitest";
import { lintSource } from "./lint-source.ts";

const SCREEN_FILE =
  "applications/web/products/sign-in/entry-screens/entry-screens.tsx";
const ROUTE_LINK_FILE = "applications/web/layout/route-link.tsx";
const LINT_TIMEOUT_MILLISECONDS = 60_000;

describe("screenGuards", { timeout: LINT_TIMEOUT_MILLISECONDS }, () => {
  it.each([
    ["a raw button", "export const a = <button>Save</button>;", "Use Button"],
    ["a raw link", "export const a = <a href='/'>Home</a>;", "Use Link"],
    ["a raw heading", "export const a = <h2>Jobs</h2>;", "Use Text"],
    ["a raw paragraph", "export const a = <p>Hello</p>;", "Use Text"],
    [
      "an inline style",
      "export const a = <Text style={{ margin: 0 }}>Hi</Text>;",
      "No inline styles",
    ],
    [
      "createElement with a tag name",
      "import { createElement } from 'react';\nexport const a = createElement('div');",
      "createElement",
    ],
    [
      "dangerouslySetInnerHTML",
      "export const a = <Box dangerouslySetInnerHTML={{ __html: 'x' }} />;",
      "dangerouslySetInnerHTML",
    ],
    [
      "an import of next/link",
      "import Link from 'next/link';\nexport const a = Link;",
      "RouteLink",
    ],
    ["a re-export", "export * from './other.ts';", "No re-exports"],
  ])("refuses %s in a screen", async (_name, source, expected) => {
    const messages = await lintSource(source, SCREEN_FILE);
    expect(messages.some((message) => message.includes(expected))).toBe(true);
  });

  it.each([
    ["design-system components", "export const a = <Button>Save</Button>;"],
    [
      "createElement with a component",
      "import { createElement } from 'react';\nexport const a = (Card) => createElement(Card);",
    ],
    ["a layout class name", "export const a = <Box className='row' />;"],
  ])("lets a screen use %s", async (_name, source) => {
    expect(await lintSource(source, SCREEN_FILE)).toEqual([]);
  });

  it("lets the route link file import next/link", async () => {
    const source = "import Link from 'next/link';\nexport const a = Link;";
    expect(await lintSource(source, ROUTE_LINK_FILE)).toEqual([]);
  });

  it("still refuses a raw button in the route link file", async () => {
    const messages = await lintSource(
      "export const a = <button>Save</button>;",
      ROUTE_LINK_FILE,
    );
    expect(messages.some((message) => message.includes("Use Button"))).toBe(
      true,
    );
  });

  it("does not guard files outside applications", async () => {
    const source = "export const a = <button>Save</button>;";
    const messages = await lintSource(
      source,
      "packages/design-system/components/button.tsx",
    );
    expect(messages).toEqual([]);
  });
});
