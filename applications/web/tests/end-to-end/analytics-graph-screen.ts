import { weekStartsEndingNow } from "@job-finder/database/application-counts";
import {
  calendarDateText,
  readZoneParts,
  serverTimeZone,
  shortDateText,
} from "@job-finder/utilities/time-formatting";
import { expect, type Locator, type Page } from "@playwright/test";
import { minutesAgo, seedApplicationHistory } from "./database-state.ts";

const MINUTES_PER_WEEK = 7 * 1440;

export const WEEKS_BEFORE_THIS_ONE = 3;

export const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function seedApplications(count: number, weeksAgo: number): void {
  const at =
    weeksAgo === 0
      ? new Date().toISOString()
      : minutesAgo(weeksAgo * MINUTES_PER_WEEK);
  for (let index = 0; index < count; index += 1) {
    seedApplicationHistory([{ status: "applied", at }]);
  }
}

// The Sunday of the week that many weeks ago, as the page writes it.
export function weekStartText(weeksAgo: number): string {
  const weekStarts = weekStartsEndingNow(
    weeksAgo + 1,
    new Date(),
    serverTimeZone(),
  );
  return calendarDateText(weekStarts[0] ?? "");
}

const DAYS_FROM_SUNDAY_TO_WEDNESDAY = 3;
const MILLISECONDS_PER_DAY = 86_400_000;

// A time on the Wednesday of the week that many weeks ago, in UTC. Midweek
// hours keep a move in that week in any time zone.
export function wednesdayAt(weeksAgo: number, clock: string): string {
  const weekStart = weekStartsEndingNow(
    weeksAgo + 1,
    new Date(),
    serverTimeZone(),
  )[0];
  const wednesday = new Date(
    Date.parse(`${weekStart}T00:00:00.000Z`) +
      DAYS_FROM_SUNDAY_TO_WEDNESDAY * MILLISECONDS_PER_DAY,
  )
    .toISOString()
    .slice(0, "2026-12-09".length);
  return `${wednesday}T${clock}:00.000Z`;
}

type Status = Parameters<typeof seedApplicationHistory>[0][number]["status"];

// Every move is dated now, which is in this week whenever the test runs.
function seedApplication(statuses: readonly Status[], at: string): void {
  seedApplicationHistory([
    { status: "applied", at },
    ...statuses.map((status) => ({ status, at })),
  ]);
}

export function seedTwelveApplicationsThisWeek(): void {
  const at = new Date().toISOString();
  for (let count = 0; count < 4; count += 1) {
    seedApplication([], at);
  }
  for (let count = 0; count < 3; count += 1) {
    seedApplication(["rejected"], at);
  }
  for (let count = 0; count < 2; count += 1) {
    seedApplication(["interviewing", "rejected"], at);
  }
  for (let count = 0; count < 2; count += 1) {
    seedApplication(["interviewing"], at);
  }
  seedApplication(["no_response"], at);
}

// Three jobs on the Wednesday of the week three weeks before this one: two
// stay in Interviewing and one is withdrawn the same day. UTC hours keep the
// moves in one week in any time zone.
export function seedLiveInterviews(): void {
  const at = (clock: string): string =>
    wednesdayAt(WEEKS_BEFORE_THIS_ONE, clock);
  const moves = [
    { status: "applied", at: at("10:00") },
    { status: "interviewing", at: at("11:00") },
  ] as const;
  seedApplicationHistory(moves);
  seedApplicationHistory(moves);
  seedApplicationHistory([...moves, { status: "withdrawn", at: at("12:00") }]);
}

// Two jobs rejected on the Wednesday of a past week, one from Applied and one
// from Interviewing.
export function seedRejections(): void {
  const at = (clock: string): string =>
    wednesdayAt(WEEKS_BEFORE_THIS_ONE, clock);
  seedApplicationHistory([
    { status: "applied", at: at("09:00") },
    { status: "rejected", at: at("10:00") },
  ]);
  seedApplicationHistory([
    { status: "applied", at: at("09:00") },
    { status: "interviewing", at: at("10:00") },
    { status: "rejected", at: at("11:00") },
  ]);
}

// From last week's Sunday to today. The first Sunday carries its year when it
// is in an earlier year than today.
export function twoWeeksRangeText(): string {
  const now = new Date();
  const timeZone = serverTimeZone();
  const firstWeekStart = weekStartsEndingNow(2, now, timeZone)[0] ?? "";
  const firstYear = firstWeekStart.slice(0, "2026".length);
  const isEarlierYear = Number(firstYear) < readZoneParts(now, timeZone).year;
  const first = isEarlierYear
    ? `${calendarDateText(firstWeekStart)}, ${firstYear}`
    : calendarDateText(firstWeekStart);
  return `${first} to ${shortDateText(now.toISOString(), timeZone)}`;
}

export function pairsOf<Item>(items: readonly Item[]): [Item, Item][] {
  return items.flatMap((first, index) =>
    items.slice(index + 1).map((second): [Item, Item] => [first, second]),
  );
}

export function rangeLink(page: Page, name: string): Locator {
  return page
    .getByRole("navigation", { name: "Range" })
    .getByRole("link", { name, exact: true });
}

export function weekButtons(page: Page): Locator {
  return page.getByRole("main").getByRole("button");
}

export function columnOf(button: Locator): Locator {
  return button.getByTestId("weekly-column");
}

export function scale(page: Page): Locator {
  return page.getByTestId("weekly-columns-scale").locator("span");
}

export function footerLine(page: Page, text: string): Locator {
  return page.getByRole("main").locator("p", { hasText: text });
}

export async function openRange(page: Page, query: string): Promise<void> {
  await page.goto(`/analytics${query}`);
  await expect(
    page.getByRole("heading", { name: "Is applying turning into interviews?" }),
  ).toBeVisible();
}

// The end point of each piece of a curve drawn as `M x,y C c1 c2 x,y ...`.
export async function curvePoints(line: Locator): Promise<string[]> {
  const commands = (await line.getAttribute("d")) ?? "";
  return commands
    .split(/[MC]/)
    .filter((part) => part !== "")
    .map((part) => part.trim().split(" ").at(-1) ?? "");
}

const CURVE_TOLERANCE = 0.001;

// The heights in a command's pairs: one for M, three for C.
function heightsOf(commands: string): number[][] {
  return commands
    .split(/[MC]/)
    .filter((part) => part !== "")
    .map((part) =>
      part
        .trim()
        .split(" ")
        .map((pair) => Number(pair.split(",")[1])),
    );
}

function expectBetween(values: readonly number[], first: number, last: number) {
  const lowest = Math.min(first, last) - CURVE_TOLERANCE;
  const highest = Math.max(first, last) + CURVE_TOLERANCE;
  for (const value of values) {
    expect(value).toBeGreaterThanOrEqual(lowest);
    expect(value).toBeLessThanOrEqual(highest);
  }
}

// Round joins and ends, curve commands and no straight ones, and no piece
// going above or below the two points it joins.
export async function expectSoftCurve(line: Locator): Promise<void> {
  await expect(line).toHaveCSS("stroke-linejoin", "round");
  await expect(line).toHaveCSS("stroke-linecap", "round");
  const commands = (await line.getAttribute("d")) ?? "";
  expect(commands).toContain("C");
  expect(commands).not.toContain("L");
  const pieces = heightsOf(commands);
  pieces.slice(1).forEach((piece, index) => {
    const start = pieces[index]?.at(-1) ?? Number.NaN;
    expectBetween(piece, start, piece.at(-1) ?? Number.NaN);
  });
}
