import {
  defaultTreeAdapter,
  type DefaultTreeAdapterMap,
  parseFragment,
} from "parse5";

type HtmlNode = DefaultTreeAdapterMap["node"];
type HtmlParent = DefaultTreeAdapterMap["parentNode"];

const BLOCK_TAGS = new Set([
  "p",
  "div",
  "ul",
  "ol",
  "li",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
]);
const SILENT_TAGS = new Set(["script", "style", "template"]);
const LINE_BREAK = "\n";
const LIST_ITEM_MARK = "- ";
const WHITE_SPACE = /\s+/g;
const BLANK_LINES = /\n{3,}/g;

// A list item's dash waits in `isMarkPending` until the item has text, so a
// block or white space inside the item does not leave the dash alone on a line.
type TextBuilder = { text: string; isMarkPending: boolean };

function isOnOpenLine(builder: TextBuilder): boolean {
  return builder.text !== "" && !builder.text.endsWith(LINE_BREAK);
}

function endLine(builder: TextBuilder): void {
  if (isOnOpenLine(builder)) {
    builder.text += LINE_BREAK;
  }
}

// White space that would start a line is dropped, so white space between tags
// makes no line of its own.
function addText(raw: string, builder: TextBuilder): void {
  const collapsed = raw.replaceAll(WHITE_SPACE, " ");
  const text = isOnOpenLine(builder) ? collapsed : collapsed.trimStart();
  if (text === "") {
    return;
  }
  if (builder.isMarkPending) {
    builder.text += LIST_ITEM_MARK;
    builder.isMarkPending = false;
  }
  builder.text += text;
}

function addElement(
  element: DefaultTreeAdapterMap["element"],
  builder: TextBuilder,
): void {
  const tag = defaultTreeAdapter.getTagName(element);
  if (SILENT_TAGS.has(tag)) {
    return;
  }
  if (tag === "br") {
    builder.text += LINE_BREAK;
    return;
  }
  const isBlock = BLOCK_TAGS.has(tag);
  if (isBlock) {
    endLine(builder);
  }
  if (tag === "li") {
    builder.isMarkPending = true;
  }
  addChildren(element, builder);
  if (isBlock) {
    endLine(builder);
  }
  if (tag === "li") {
    builder.isMarkPending = false;
  }
}

function addNode(node: HtmlNode, builder: TextBuilder): void {
  if (defaultTreeAdapter.isTextNode(node)) {
    addText(defaultTreeAdapter.getTextNodeContent(node), builder);
  } else if (defaultTreeAdapter.isElementNode(node)) {
    addElement(node, builder);
  }
}

function addChildren(parent: HtmlParent, builder: TextBuilder): void {
  for (const child of defaultTreeAdapter.getChildNodes(parent)) {
    addNode(child, builder);
  }
}

// The HTML is only read: nothing in it runs (record 0004).
export function htmlToText(html: string): string {
  const builder: TextBuilder = { text: "", isMarkPending: false };
  addChildren(parseFragment(html), builder);
  return builder.text
    .split(LINE_BREAK)
    .map((line) => line.trim())
    .join(LINE_BREAK)
    .replaceAll(BLANK_LINES, `${LINE_BREAK}${LINE_BREAK}`)
    .trim();
}
