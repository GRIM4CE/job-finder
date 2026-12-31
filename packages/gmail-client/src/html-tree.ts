import { defaultTreeAdapter, type DefaultTreeAdapterMap } from "parse5";
import type { ParsedPosting } from "./alert-parser.ts";

export type HtmlParent = DefaultTreeAdapterMap["parentNode"];
export type HtmlElement = DefaultTreeAdapterMap["element"];

// No real title, company or location is this long. A longer text means a
// parser read the wrong part of a changed layout.
const MAX_FIELD_LENGTH = 300;
const WHITE_SPACE = /\s+/g;

export function tidy(text: string): string {
  return text.replaceAll(WHITE_SPACE, " ").trim();
}

export function attributeOf(
  element: HtmlElement,
  name: string,
): string | undefined {
  return element.attrs.find((attribute) => attribute.name === name)?.value;
}

export function elementsUnder(node: HtmlParent): HtmlElement[] {
  const found: HtmlElement[] = [];
  for (const child of defaultTreeAdapter.getChildNodes(node)) {
    if (defaultTreeAdapter.isElementNode(child)) {
      found.push(child, ...elementsUnder(child));
    }
  }
  return found;
}

// The parsers read fields by position, so a changed layout can put a paragraph
// where a title was expected. Throwing stores the message as failed instead of
// storing wrong data (record 0059).
export function checkedPosting(
  posting: ParsedPosting,
  where: string,
): ParsedPosting {
  const fields = [
    ["title", posting.title],
    ["company", posting.company],
    ["location", posting.location],
  ] as const;
  for (const [name, text] of fields) {
    if (text !== undefined && text.length > MAX_FIELD_LENGTH) {
      throw new Error(
        `The ${where} has a ${name} longer than ${String(MAX_FIELD_LENGTH)} characters.`,
      );
    }
  }
  return posting;
}
