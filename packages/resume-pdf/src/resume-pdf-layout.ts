// Draws a resume's sheet with pdfkit, as the old renderer laid it out.
import { readFileSync } from "node:fs";
import path from "node:path";
import type {
  EntryLayout,
  ResumeLayout,
  SectionLayout,
} from "@job-finder/database/resume-layout-queries";
import type { BoldSpan } from "@job-finder/database/resume-queries";
import type {
  ResumeSheet,
  SheetSection,
  SkillLine,
} from "@job-finder/resume-building/resume-sheet";
import PDFDocument from "pdfkit";
import {
  drawRuns,
  type Pen,
  type Run,
  runsOf,
  textOf,
  widthOfRuns,
} from "./bold-runs.ts";
import {
  BULLET,
  contactLineOf,
  DATES_MARGIN,
  ENTRY_ROOM,
  FIT,
  FONTS,
  GAPS,
  NO_SHAPING,
  PAGE,
  RESULT_BULLET,
  RULES,
  STYLES,
  TEXT_WIDTH,
  type TextStyle,
  TOP_THIRD_BASELINE,
} from "./layout-measures.ts";
import type {
  PdfInput,
  PdfResult,
  PdfStop,
  WidePart,
} from "./make-resume-pdf.ts";

const FONT_FOLDER = path.join(import.meta.dirname, "../../design-system/fonts");

// pdfkit's types take only a list of features to turn on. It is an object that
// turns them off.
const FEATURES = NO_SHAPING as unknown as PDFKit.Mixins.OpenTypeFeatures[];

type Entry = Extract<SheetSection, { kind: "entries" }>["entries"][number];

class Stopped extends Error {
  readonly stop: PdfStop;

  constructor(stop: PdfStop) {
    super(stop.reason);
    this.stop = stop;
  }
}

type Drawing = {
  readonly document: PDFKit.PDFDocument;
  // That of the line drawn last, or of the one about to be drawn.
  baseline: number;
  pageCount: number;
  // How many of the layout's lines lie in the first page's top third.
  topThirdLines: number;
  readonly shouldKeepHeadings: boolean;
  // Whether a heading was drawn with no room under it for its first entry.
  hasLoneHeading: boolean;
};

// Every font is opened before the first line, so that none is replaced by one
// of pdfkit's own.
function openFonts(document: PDFKit.PDFDocument): void {
  try {
    for (const font of FONTS) {
      const file = path.join(FONT_FOLDER, `${font}.ttf`);
      document.registerFont(font, readFileSync(file));
      document.font(font);
    }
  } catch {
    throw new Stopped({ reason: "missing_font" });
  }
}

// Starts a new page when the line, with the room it asks for, would end too low.
function fit(drawing: Drawing, room = 0): void {
  if (drawing.baseline + room > PAGE.lastBaseline) {
    drawing.document.addPage();
    drawing.baseline = PAGE.laterBaseline;
    drawing.pageCount += 1;
  }
}

function widthOf(
  { document }: Drawing,
  text: string,
  style: TextStyle,
  size: number = style.size,
): number {
  return document
    .font(style.font)
    .fontSize(size)
    .widthOfString(text, { features: FEATURES });
}

type Placed = {
  readonly x?: number;
  readonly size?: number;
  // Above the drawing's baseline.
  readonly raise?: number;
};

function write(
  drawing: Drawing,
  text: string,
  style: TextStyle,
  { x = PAGE.left, size = style.size, raise = 0 }: Placed = {},
): void {
  drawing.document
    .font(style.font)
    .fontSize(size)
    .fillColor(style.color)
    .text(text, x, drawing.baseline - raise, {
      lineBreak: false,
      baseline: "alphabetic",
      features: FEATURES,
    });
}

type OneLine = {
  readonly part: WidePart;
  readonly room?: number;
  readonly smallestShare?: number;
};

// A part that may not wrap: drawn smaller where it is too wide for its room.
// Returns the share of its size it was drawn at, undefined at full size.
function writeOneLine(
  drawing: Drawing,
  text: string,
  style: TextStyle,
  { part, room = TEXT_WIDTH, smallestShare = FIT.smallestShare }: OneLine,
): number | undefined {
  const width = widthOf(drawing, text, style);
  const size =
    width <= room + FIT.slack
      ? style.size
      : Math.max((style.size * room) / width, style.size * smallestShare);
  if (widthOf(drawing, text, style, size) > room + FIT.slack) {
    throw new Stopped({ reason: "line_too_wide", part });
  }
  write(drawing, text, style, { size });
  return size === style.size ? undefined : size / style.size;
}

function penOf(drawing: Drawing): Pen {
  return {
    widthOf: (text, style) => widthOf(drawing, text, style),
    write: (text, style, x) => {
      write(drawing, text, style, { x });
    },
  };
}

type Wrapping = {
  // That of the lines after the first.
  readonly room?: number;
  readonly spans?: readonly BoldSpan[];
};

type Place = { start: number; end: number };

// A last line of one word takes the last word of the line before, where that
// line keeps a word and the two fit. No line is added or removed.
function joinLastWords(
  text: string,
  places: readonly Place[],
  isInRoom: (start: number, end: number) => boolean,
): void {
  const [last, before] = places.toReversed();
  if (before === undefined || /\s/.test(text.slice(last.start, last.end))) {
    return;
  }
  const words = [...text.slice(before.start, before.end).matchAll(/\S+/g)];
  const [moved, kept] = words.toReversed();
  if (kept === undefined) {
    return;
  }
  const start = before.start + moved.index;
  if (isInRoom(start, last.end)) {
    before.end = before.start + kept.index + kept[0].length;
    last.start = start;
  }
}

// Word by word, as many on each line as its room takes, but for a lone last word.
function wrap(
  drawing: Drawing,
  text: string,
  firstRoom: number,
  { room = firstRoom, spans = [] }: Wrapping = {},
): Run[][] {
  const runsOfLine = (start: number, end: number) =>
    runsOf(text, spans, start, end);
  const pen = penOf(drawing);
  const isWithin = (start: number, end: number, of: number) =>
    widthOfRuns(runsOfLine(start, end), STYLES.body, pen) <= of;
  const places: Place[] = [];
  for (const { 0: word, index } of text.matchAll(/\S+/g)) {
    const end = index + word.length;
    const line = places.at(-1);
    const lineRoom = places.length === 1 ? firstRoom : room;
    if (line !== undefined && isWithin(line.start, end, lineRoom)) {
      line.end = end;
    } else {
      places.push({ start: index, end });
    }
  }
  // The last of two lines or more has the room of the later ones.
  joinLastWords(text, places, (start, end) => isWithin(start, end, room));
  return places.map(({ start, end }) => runsOfLine(start, end));
}

// The first line is on the drawing's baseline. The later ones are at laterX.
function writeLines(
  drawing: Drawing,
  lines: readonly (readonly Run[])[],
  style: TextStyle,
  x: number = PAGE.left,
  laterX = x,
): void {
  for (const [index, runs] of lines.entries()) {
    if (index > 0) {
      drawing.baseline += GAPS.wrappedLine;
    }
    fit(drawing);
    if (drawing.pageCount === 1 && drawing.baseline <= TOP_THIRD_BASELINE) {
      drawing.topThirdLines += 1;
    }
    drawRuns(runs, style, index === 0 ? x : laterX, penOf(drawing));
  }
}

type Wrapped = {
  readonly x?: number;
  readonly spans?: readonly BoldSpan[];
};

// Returns the lines it broke the text into.
function writeWrapped(
  drawing: Drawing,
  text: string,
  style: TextStyle,
  { x = PAGE.left, spans }: Wrapped = {},
): string[] {
  const lines = wrap(drawing, text, PAGE.right - x, { spans });
  writeLines(drawing, lines, style, x);
  return lines.map(textOf);
}

function rule({ document }: Drawing, y: number, color: string): void {
  document
    .moveTo(PAGE.left, y)
    .lineTo(PAGE.right, y)
    .lineWidth(RULES.thickness)
    .strokeColor(color)
    .stroke();
}

// The name, the title and the contacts, over a rule. A part the sheet does not
// hold is left out with its distance.
function drawHeader(
  drawing: Drawing,
  sheet: ResumeSheet,
): Omit<ResumeLayout, "sections"> {
  const { name, title, contacts } = sheet;
  const shares: { name?: number; title?: number; contact?: number } = {};
  let isStarted = false;
  const next = (gap: number) => {
    drawing.baseline += isStarted ? gap : 0;
    isStarted = true;
  };
  if (name !== undefined) {
    next(0);
    shares.name = writeOneLine(drawing, name, STYLES.name, {
      part: "name",
      smallestShare: FIT.smallestNameShare,
    });
  }
  if (title !== undefined) {
    next(GAPS.nameToTitle);
    shares.title = writeOneLine(drawing, title, STYLES.title, {
      part: "title",
    });
  }
  if (contacts.length > 0) {
    next(GAPS.titleToContact);
    const line = contactLineOf(contacts);
    shares.contact = writeOneLine(drawing, line, STYLES.contact, {
      part: "contact",
    });
  }
  if (isStarted) {
    const ruleAt = drawing.baseline + GAPS.contactToRule;
    rule(drawing, ruleAt, RULES.headerColor);
    drawing.baseline = ruleAt + GAPS.ruleToFirstHeading;
  }
  return shares;
}

// The role, then its dates at the right, a little higher.
function drawEntryTop(
  drawing: Drawing,
  { heading, dates }: Entry,
): number | undefined {
  const datesWidth = dates === null ? 0 : widthOf(drawing, dates, STYLES.dates);
  const taken = dates === null ? 0 : datesWidth + DATES_MARGIN;
  const share = writeOneLine(drawing, heading, STYLES.role, {
    part: "role",
    room: TEXT_WIDTH - taken,
  });
  if (dates !== null) {
    write(drawing, dates, STYLES.dates, {
      x: PAGE.right - datesWidth,
      raise: GAPS.datesAboveRole,
    });
  }
  return share;
}

function drawDot({ document, baseline }: Drawing, left: number): void {
  const radius = BULLET.dotWidth / 2;
  document
    .circle(left + radius, baseline - BULLET.dotAboveBaseline, radius)
    .fill(BULLET.dotColor);
}

// A dot and its text. Returns the lines it broke the text into.
function writeBullet(
  drawing: Drawing,
  text: string,
  {
    textLeft,
    dotLeft,
    spans,
  }: {
    readonly textLeft: number;
    readonly dotLeft: number;
    readonly spans?: readonly BoldSpan[];
  },
): string[] {
  fit(drawing);
  drawDot(drawing, dotLeft);
  return writeWrapped(drawing, text, STYLES.body, { x: textLeft, spans });
}

function drawBullets(drawing: Drawing, entry: Entry): string[][] {
  const firstGap =
    entry.description === undefined
      ? GAPS.beforeNextPart
      : GAPS.descriptionToBullet;
  return entry.lines.map((line, index) => {
    drawing.baseline += index === 0 ? firstGap : GAPS.bullet;
    return writeBullet(drawing, line.text, BULLET);
  });
}

function drawCompany(drawing: Drawing, company: string): number | undefined {
  drawing.baseline += GAPS.roleToCompany;
  fit(drawing);
  return writeOneLine(drawing, company, STYLES.company, { part: "company" });
}

function drawDescription(drawing: Drawing, description: string): string[] {
  drawing.baseline += GAPS.beforeNextPart;
  return writeWrapped(drawing, description, STYLES.description);
}

function drawEntry(drawing: Drawing, entry: Entry): EntryLayout {
  fit(drawing, ENTRY_ROOM);
  const role = drawEntryTop(drawing, entry);
  const company =
    entry.company === undefined
      ? undefined
      : drawCompany(drawing, entry.company);
  const description =
    entry.description === undefined
      ? undefined
      : drawDescription(drawing, entry.description);
  const bullets = drawBullets(drawing, entry);
  return { role, company, description, bullets };
}

// The group's name or a role, then the rest on the same line and at the left after it.
function drawSkillRow(drawing: Drawing, { label, names }: SkillLine): string[] {
  fit(drawing);
  let namesAt: number = PAGE.left;
  if (label !== undefined) {
    write(drawing, label, STYLES.groupName);
    namesAt +=
      widthOf(drawing, label, STYLES.groupName) +
      widthOf(drawing, " ", STYLES.body);
  }
  const lines = wrap(drawing, names, PAGE.right - namesAt, {
    room: TEXT_WIDTH,
  });
  writeLines(drawing, lines, STYLES.body, namesAt, PAGE.left);
  return lines.map(textOf);
}

// Draws each of a section's items, its baseline a gap below the one before.
function drawEach<Item, Drawn>(
  drawing: Drawing,
  items: readonly Item[],
  gap: number,
  draw: (drawing: Drawing, item: Item) => Drawn,
): Drawn[] {
  return items.map((item, index) => {
    drawing.baseline += index === 0 ? 0 : gap;
    return draw(drawing, item);
  });
}

// With no paragraph, the first result line stands where one would.
function drawParagraphs(
  drawing: Drawing,
  { paragraphs, bullets, bold }: Extract<SheetSection, { kind: "paragraphs" }>,
): SectionLayout {
  const drawn = {
    kind: "paragraphs" as const,
    paragraphs: drawEach(
      drawing,
      paragraphs.map((text, index) => ({
        text,
        spans: bold?.paragraphs[index],
      })),
      GAPS.paragraph,
      (on, { text, spans }) => writeWrapped(on, text, STYLES.body, { spans }),
    ),
  };
  if (bullets === undefined) {
    return drawn;
  }
  const lines = bullets.map((text, index) => {
    drawing.baseline +=
      index === 0 && paragraphs.length === 0 ? 0 : GAPS.bullet;
    const spans = bold?.bullets[index];
    return writeBullet(drawing, text, { ...RESULT_BULLET, spans });
  });
  return { ...drawn, bullets: lines };
}

function drawBody(drawing: Drawing, section: SheetSection): SectionLayout {
  if (section.kind === "paragraphs") {
    return drawParagraphs(drawing, section);
  }
  if (section.kind === "entries") {
    const entries = drawEach(drawing, section.entries, GAPS.entry, drawEntry);
    return { kind: "entries", entries };
  }
  const gap = section.kind === "roles" ? GAPS.paragraph : GAPS.skillRow;
  const rows = drawEach(drawing, section.lines, gap, drawSkillRow);
  return { kind: "rows", rows };
}

// A heading asks only for the room to its first line, as in the old renderer.
// One over entries that would be alone at the foot of a page moves to the next
// page with its first entry, but only if the PDF has as many pages either way.
function drawSection(drawing: Drawing, section: SheetSection): SectionLayout {
  const isEntries = section.kind === "entries";
  const toFirstLine = isEntries ? GAPS.headingToEntry : GAPS.headingToLine;
  const toFirstEntry = toFirstLine + ENTRY_ROOM;
  const isKept = isEntries && drawing.shouldKeepHeadings;
  fit(drawing, isKept ? toFirstEntry : toFirstLine);
  if (isEntries && drawing.baseline + toFirstEntry > PAGE.lastBaseline) {
    drawing.hasLoneHeading = true;
  }
  write(drawing, section.heading.toUpperCase(), STYLES.sectionHeading);
  rule(drawing, drawing.baseline + GAPS.headingToRule, RULES.sectionColor);
  drawing.baseline += toFirstLine;
  return drawBody(drawing, section);
}

// Returns how it set the text, as it drew it.
function drawSheet(drawing: Drawing, sheet: ResumeSheet): ResumeLayout {
  const header = drawHeader(drawing, sheet);
  let gap = 0;
  const sections = sheet.sections.map((section) => {
    drawing.baseline += gap;
    const drawn = drawSection(drawing, section);
    gap = section.kind === "entries" ? GAPS.afterEntries : GAPS.afterSection;
    return drawn;
  });
  return { ...header, sections };
}

// Nothing here changes between runs, so the same input gives the same bytes.
function newDocument({ sheet, createdAt }: PdfInput): PDFKit.PDFDocument {
  const { name, title } = sheet;
  return new PDFDocument({
    size: [PAGE.width, PAGE.height],
    margin: 0,
    // No built-in font is loaded to fall back to.
    font: "",
    info: {
      Title: [name, title].filter((part) => part !== undefined).join(" - "),
      Author: name ?? "",
      CreationDate: new Date(createdAt),
    },
  });
}

function bytesOf(document: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    document.on("data", (chunk: Buffer) => chunks.push(chunk));
    document.on("end", () => {
      resolve(Buffer.concat(chunks));
    });
    document.on("error", reject);
  });
}

// One drawing of the whole sheet. Its PDF is written out only once ended.
function drawOnce(input: PdfInput, shouldKeepHeadings: boolean) {
  const document = newDocument(input);
  const pdf = bytesOf(document);
  const drawing: Drawing = {
    document,
    baseline: PAGE.firstBaseline,
    pageCount: 1,
    topThirdLines: 0,
    shouldKeepHeadings,
    hasLoneHeading: false,
  };
  openFonts(document);
  const layout = drawSheet(drawing, input.sheet);
  return { drawing, pdf, layout };
}

// The drawing to write out: the first, or the one with its headings kept.
function drawChosen(input: PdfInput) {
  const first = drawOnce(input, false);
  if (!first.drawing.hasLoneHeading) {
    return first;
  }
  const kept = drawOnce(input, true);
  return kept.drawing.pageCount === first.drawing.pageCount ? kept : first;
}

export async function drawResumePdf(input: PdfInput): Promise<PdfResult> {
  let chosen: ReturnType<typeof drawOnce>;
  try {
    chosen = drawChosen(input);
  } catch (error) {
    if (error instanceof Stopped) {
      return { kind: "stopped", stop: error.stop };
    }
    throw error;
  }
  const { drawing, pdf, layout } = chosen;
  drawing.document.end();
  const { pageCount, topThirdLines } = drawing;
  return { kind: "made", pdf: await pdf, pageCount, layout, topThirdLines };
}
