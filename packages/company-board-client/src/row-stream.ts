// Cuts a JSON list of objects into its rows as its bytes arrive, so that no
// more than one row is ever held and parsed.

// "first" is before the first row, and "next" after a comma.
type Place = "before" | "first" | "separator" | "next" | "row" | "after";

type Cutter = {
  place: Place;
  // The braces and brackets of the row that are still open.
  depth: number;
  isInString: boolean;
  // The piece before ended on a backslash.
  isEscaped: boolean;
  // The row's text from earlier pieces.
  head: string;
};

// What may stand between rows, by where the cutter is.
const STEPS: Readonly<Record<Place, Readonly<Record<string, Place>>>> = {
  before: { "[": "first" },
  first: { "{": "row", "]": "after" },
  separator: { ",": "next", "]": "after" },
  next: { "{": "row" },
  row: {},
  after: {},
};

const WHITE_SPACE = new Set([" ", "\t", "\n", "\r"]);
const ROW_MARKS = /["\\{}[\]]/g;
const BROKEN_MESSAGE = "A file of the collection is not a list of rows.";

function stepBetween(cutter: Cutter, character: string): void {
  if (WHITE_SPACE.has(character)) {
    return;
  }
  const steps = STEPS[cutter.place];
  if (!Object.hasOwn(steps, character)) {
    throw new Error(BROKEN_MESSAGE);
  }
  cutter.place = steps[character];
  if (cutter.place === "row") {
    cutter.depth = 1;
  }
}

// Takes one mark of a row, and says whether the row ends with it.
function isRowClosedBy(cutter: Cutter, mark: string): boolean {
  if (cutter.isInString) {
    cutter.isInString = mark !== '"';
  } else if (mark === '"') {
    cutter.isInString = true;
  } else if (mark === "{" || mark === "[") {
    cutter.depth += 1;
  } else if (mark === "}" || mark === "]") {
    cutter.depth -= 1;
    return cutter.depth === 0;
  }
  return false;
}

// The index just past the row's end in this piece of text, or undefined when the
// row goes on. An escaped character is passed over, in the next piece if need be.
function findRowEnd(
  cutter: Cutter,
  text: string,
  from: number,
): number | undefined {
  ROW_MARKS.lastIndex = from;
  // Each mark is one character, so no match is built for the millions of them.
  while (ROW_MARKS.test(text)) {
    const mark = text[ROW_MARKS.lastIndex - 1];
    if (mark === "\\") {
      cutter.isEscaped = ROW_MARKS.lastIndex === text.length;
      ROW_MARKS.lastIndex += 1;
    } else if (isRowClosedBy(cutter, mark)) {
      return ROW_MARKS.lastIndex;
    }
  }
  return undefined;
}

// The rows that end in this piece of text.
function* rowsIn(cutter: Cutter, text: string): Generator<unknown> {
  let index = 0;
  if (cutter.isEscaped && text !== "") {
    cutter.isEscaped = false;
    index = 1;
  }
  let start = 0;
  while (index < text.length) {
    if (cutter.place !== "row") {
      stepBetween(cutter, text[index]);
      start = index;
      index += 1;
      continue;
    }
    const end = findRowEnd(cutter, text, index);
    if (end === undefined) {
      break;
    }
    const row = cutter.head + text.slice(start, end);
    cutter.head = "";
    cutter.place = "separator";
    index = end;
    yield JSON.parse(row) as unknown;
  }
  if (cutter.place === "row") {
    cutter.head += text.slice(start);
  }
}

// Each row, parsed, as soon as its last byte has arrived. Throws for bytes that
// are not a whole list of objects.
export async function* cutRows(
  pieces: AsyncIterable<Uint8Array>,
): AsyncGenerator<unknown> {
  const decoder = new TextDecoder("utf-8");
  const cutter: Cutter = {
    place: "before",
    depth: 0,
    isInString: false,
    isEscaped: false,
    head: "",
  };
  for await (const piece of pieces) {
    yield* rowsIn(cutter, decoder.decode(piece, { stream: true }));
  }
  yield* rowsIn(cutter, decoder.decode());
  if (cutter.place !== "after") {
    throw new Error(BROKEN_MESSAGE);
  }
}
