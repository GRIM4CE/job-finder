export type DescriptionBlock =
  | { readonly kind: "heading"; readonly text: string }
  | { readonly kind: "list"; readonly items: readonly string[] }
  | { readonly kind: "paragraph"; readonly text: string };

const LIST_MARK = "- ";

// A line this short, with no period at its end, is a heading.
const LONGEST_HEADING = 59;

const LINE_BREAK = /\r\n|\r|\n/;

function blockOfLine(line: string): DescriptionBlock {
  return line.length <= LONGEST_HEADING && !line.endsWith(".")
    ? { kind: "heading", text: line }
    : { kind: "paragraph", text: line };
}

// The stored text is plain lines, and untrusted: each block holds text only.
// Blank lines are dropped, "- " lines in a row make one list, and every other
// line is a heading or a paragraph.
export function descriptionBlocksOf(text: string): DescriptionBlock[] {
  const blocks: DescriptionBlock[] = [];
  let items: string[] = [];
  for (const line of text.split(LINE_BREAK).map((part) => part.trim())) {
    if (line === "") {
      continue;
    }
    if (line.startsWith(LIST_MARK)) {
      items.push(line.slice(LIST_MARK.length).trim());
      continue;
    }
    if (items.length > 0) {
      blocks.push({ kind: "list", items });
      items = [];
    }
    blocks.push(blockOfLine(line));
  }
  if (items.length > 0) {
    blocks.push({ kind: "list", items });
  }
  return blocks;
}
