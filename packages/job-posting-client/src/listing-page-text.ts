import {
  defaultTreeAdapter,
  type DefaultTreeAdapterMap,
  parse,
  serialize,
} from "parse5";
import { htmlToText } from "./html-to-text.ts";

type HtmlElement = DefaultTreeAdapterMap["element"];
type HtmlParent = DefaultTreeAdapterMap["parentNode"];

// At about four characters a token, this keeps a prompt under the 100,000-token
// price step of Claude Haiku 5.5.
export const PAGE_TEXT_LIMIT = 100_000;

const SILENT_TAGS = new Set([
  "script",
  "style",
  "noscript",
  "template",
  "svg",
  "nav",
]);
// A footer inside one of these is that part's own, and a listing may end in it.
const PART_TAGS = new Set(["main", "article", "section"]);
const WHITE_SPACE = /\s+/g;
const BLANK_LINE = "\n\n";
const HIGH_SURROGATES = /[\uD800-\uDBFF]$/;

function elementsOf(parent: HtmlParent): HtmlElement[] {
  return defaultTreeAdapter
    .getChildNodes(parent)
    .filter((node) => defaultTreeAdapter.isElementNode(node));
}

function findElement(parent: HtmlParent, tag: string): HtmlElement | undefined {
  for (const element of elementsOf(parent)) {
    if (defaultTreeAdapter.getTagName(element) === tag) {
      return element;
    }
    const inside = findElement(element, tag);
    if (inside !== undefined) {
      return inside;
    }
  }
  return undefined;
}

function dropSilentElements(parent: HtmlParent, isInPart = false): void {
  for (const element of elementsOf(parent)) {
    const tag = defaultTreeAdapter.getTagName(element);
    if (SILENT_TAGS.has(tag) || (tag === "footer" && !isInPart)) {
      defaultTreeAdapter.detachNode(element);
    } else {
      dropSilentElements(element, isInPart || PART_TAGS.has(tag));
    }
  }
}

function titleOf(document: HtmlParent): string {
  const title = findElement(document, "title");
  if (title === undefined) {
    return "";
  }
  return defaultTreeAdapter
    .getChildNodes(title)
    .filter((node) => defaultTreeAdapter.isTextNode(node))
    .map((node) => defaultTreeAdapter.getTextNodeContent(node))
    .join("")
    .replaceAll(WHITE_SPACE, " ")
    .trim();
}

// Never leaves half of a character that is made of two code units.
function cutToLimit(text: string): string {
  const cut = text.slice(0, PAGE_TEXT_LIMIT);
  return text.length > PAGE_TEXT_LIMIT && HIGH_SURROGATES.test(cut)
    ? cut.slice(0, -1)
    : cut;
}

// The HTML is only read: nothing in it runs.
export function listingPageText(html: string): string {
  const document = parse(html);
  const title = titleOf(document);
  const body = findElement(document, "body");
  if (body !== undefined) {
    dropSilentElements(body);
  }
  const bodyText = body === undefined ? "" : htmlToText(serialize(body));
  return cutToLimit(
    [title, bodyText].filter((part) => part !== "").join(BLANK_LINE),
  );
}
