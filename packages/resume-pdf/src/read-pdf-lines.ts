// Reads a PDF's lines back with unpdf, which shares no code with what drew them.
import { getDocumentProxy } from "unpdf";

export type PdfLine = {
  // From 1.
  readonly page: number;
  readonly text: string;
  readonly left: number;
  // Measured down from the top of the page.
  readonly baseline: number;
  readonly size: number;
};

export type PdfLines = {
  readonly pageCount: number;
  // In the order the PDF holds them.
  readonly lines: readonly PdfLine[];
};

type ReadDocument = Awaited<ReturnType<typeof getDocumentProxy>>;

// `end` is where the run's last text that is not blank ends. The reader gives a
// gap between two texts as a space of its own, which must not count as text.
type Run = PdfLine & { readonly font: string; readonly end: number };

// How far from the end of a run, in points, another may start and touch it.
const TOUCHING = 0.5;

// Runs of one font on one baseline, and those of two fonts that touch, such as
// a bold word and the comma after it.
function isSameLine(run: Run, next: Run): boolean {
  return (
    run.page === next.page &&
    run.baseline === next.baseline &&
    run.size === next.size &&
    (run.font === next.font || Math.abs(next.left - run.end) <= TOUCHING)
  );
}

// The page's pieces of text, those of one line joined: the reader splits a line
// at a wide space.
async function runsOfPage(
  document: ReadDocument,
  page: number,
): Promise<Run[]> {
  const read = await document.getPage(page);
  const [, , , height] = read.view;
  const { items } = await read.getTextContent();
  const runs: Run[] = [];
  for (const item of items) {
    if (!("str" in item) || item.str === "") {
      continue;
    }
    const [, , , size, left, fromBottom] = item.transform as number[];
    const next = {
      page,
      text: item.str,
      left,
      baseline: height - fromBottom,
      size,
      font: item.fontName,
      end: left + item.width,
    };
    const last = runs.at(-1);
    if (last !== undefined && isSameLine(last, next)) {
      runs[runs.length - 1] = {
        ...last,
        text: last.text + next.text,
        font: next.font,
        end: next.text.trim() === "" ? last.end : next.end,
      };
    } else {
      runs.push(next);
    }
  }
  return runs;
}

async function linesOf(document: ReadDocument): Promise<PdfLine[]> {
  const lines: PdfLine[] = [];
  for (let page = 1; page <= document.numPages; page += 1) {
    for (const run of await runsOfPage(document, page)) {
      const { text, left, baseline, size } = run;
      const trimmed = text.trim();
      if (trimmed !== "") {
        lines.push({ page, text: trimmed, left, baseline, size });
      }
    }
  }
  return lines;
}

export async function readPdfLines(pdf: Uint8Array): Promise<PdfLines> {
  // A copy, because the reader takes the bytes it is given.
  const document = await getDocumentProxy(new Uint8Array(pdf));
  try {
    return { pageCount: document.numPages, lines: await linesOf(document) };
  } finally {
    await document.loadingTask.destroy();
  }
}
