// What the top of one pick of the page lacks: a stronger piece it had no room
// to use, or did not have. No database and no model.
import type { AskRow } from "@job-finder/database/deep-read-queries";
import type { ResumeTop } from "@job-finder/database/resume-queries";
import type { NewTopGap } from "@job-finder/database/top-gap-queries";
import { bulletsOf } from "@job-finder/portfolio-client/resume-bank";
import { weighedAsksOf } from "./bullet-wording.ts";
import { isMustHave, type Picking } from "./pick-bullets.ts";
import {
  provenOnPageOf,
  type TopInput,
  usableResultsOf,
} from "./resume-top.ts";

export type TopGapInput = Pick<
  TopInput,
  "bank" | "read" | "rules" | "picked" | "matches"
> & {
  // Each ask's coverage.
  readonly asks: Picking["asks"];
  // Absent from a resume with no top.
  readonly top: ResumeTop | undefined;
};

// The bullet named by its id in the file.
export type TopGapPiece = Omit<NewTopGap, "bankBulletId"> & {
  readonly bulletKey: string | null;
};

const RESULT_COUNT = 2;

function isFullyProving(
  { matches }: TopGapInput,
  bulletKey: string,
  { id }: AskRow,
): boolean {
  return (matches.get(bulletKey) ?? []).some(
    ({ ask, match }) => ask.id === id && match === "full",
  );
}

// The duties and people skills a bullet on the page proves that no fit phrase
// of the file names.
function unphrasedAskIdsOf(input: TopGapInput): ReadonlySet<number> {
  const named = new Set(
    input.bank.summaries
      .filter(({ kind }) => kind === "fit")
      .flatMap(({ asks = [] }) => asks.map((name) => name.toLowerCase())),
  );
  return new Set(
    provenOnPageOf(input)
      .filter(
        ({ kind, name }) =>
          kind !== "technology" && !named.has(name.toLowerCase()),
      )
      .map(({ id }) => id),
  );
}

// The bullet that could carry a result line: the first on the page that fully
// proves the ask, or else the first in the file. Undefined when none does, and
// when a usable line stands on one that does.
function carrierOf(input: TopGapInput, ask: AskRow): string | undefined {
  const proves = (bulletKey: string) => isFullyProving(input, bulletKey, ask);
  const hasLine = usableResultsOf(input).some(({ bulletIds }) =>
    bulletIds.some(proves),
  );
  if (hasLine) {
    return undefined;
  }
  // The rows of the page are in its order.
  const onPage = input.picked
    .filter(({ placement }) => placement === "page")
    .map(({ bulletKey }) => bulletKey);
  const inFile = bulletsOf(input.bank).map(({ id }) => id);
  return [...onPage, ...inFile].find(proves);
}

// Whether no bullet proves the ask, and no fact of the bank does either.
function isUnproven(input: TopGapInput, ask: AskRow): boolean {
  const isByBullet = bulletsOf(input.bank).some(({ id }) =>
    isFullyProving(input, id, ask),
  );
  const isProven = input.asks.some(
    ({ askId, coverage }) => askId === ask.id && coverage === "proven",
  );
  return !isByBullet && !isProven;
}

function gapsOfAsk(
  input: TopGapInput,
  ask: AskRow,
  unphrased: ReadonlySet<number>,
): TopGapPiece[] {
  const gapOf = (
    kind: TopGapPiece["kind"],
    bulletKey: string | null = null,
  ) => ({ kind, askId: ask.id, bulletKey });
  const carrier = carrierOf(input, ask);
  return [
    ...(unphrased.has(ask.id) ? [gapOf("no_fit_phrase")] : []),
    ...(carrier === undefined ? [] : [gapOf("no_result_line", carrier)]),
    ...(isUnproven(input, ask) ? [gapOf("no_bullet")] : []),
  ];
}

// The heaviest ask first, and the piece about the count of result lines last.
export function topGapsOf(input: TopGapInput): TopGapPiece[] {
  const unphrased = unphrasedAskIdsOf(input);
  const gaps = weighedAsksOf(input.read.asks)
    .filter(isMustHave)
    .flatMap((ask) => gapsOfAsk(input, ask, unphrased));
  const resultCount = input.top?.results?.length ?? 0;
  return resultCount < RESULT_COUNT
    ? [...gaps, { kind: "few_result_lines", askId: null, bulletKey: null }]
    : gaps;
}
