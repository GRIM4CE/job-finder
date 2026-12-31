import type {
  Knockout,
  KnockoutKind,
  NewAsk,
} from "@job-finder/database/deep-read-queries";
import type { KnockoutCheck } from "@job-finder/database/posting-read-columns";
import { findQuote } from "./posting-text.ts";

export type ComparedRead = {
  readonly asks: readonly Pick<NewAsk, "label" | "quotes">[];
  readonly knockouts: readonly Knockout[];
};

export type ReadDifference = {
  readonly mustHaveCount: number;
  readonly missedMustHaves: number;
  readonly missedKnockouts: number;
};

// The lines of the description that hold any of the quotes.
function linesHolding(
  description: string,
  quotes: readonly string[],
): readonly number[] {
  return quotes.flatMap(
    (quote) => findQuote(description, quote)?.lineIndexes ?? [],
  );
}

function sharesLine(
  description: string,
  lines: ReadonlySet<number>,
  quotes: readonly string[],
): boolean {
  return linesHolding(description, quotes).some((line) => lines.has(line));
}

// The save read's knockouts that neither the earlier read nor its check held. A
// `years` or `degree` one is held by its kind, an `other` one by its line.
function newKnockouts(
  description: string,
  saveRead: ComparedRead,
  earlierRead: ComparedRead,
  earlierCheck: KnockoutCheck | undefined,
): readonly Knockout[] {
  const otherLines = new Set(
    linesHolding(
      description,
      earlierRead.knockouts
        .filter(({ kind }) => kind === "other")
        .map(({ quote }) => quote),
    ),
  );
  const isChecked = (kind: KnockoutKind): boolean =>
    earlierCheck?.kinds.includes(kind) === true;
  const wasHeld = ({ kind, quote }: Knockout): boolean =>
    isChecked(kind) ||
    (kind === "other"
      ? sharesLine(description, otherLines, [quote])
      : earlierRead.knockouts.some((earlier) => earlier.kind === kind));
  return saveRead.knockouts.filter((knockout) => !wasHeld(knockout));
}

// What the save read found that the read before it had not (record 0136). It
// counts by line, not by name. An earlier read with no check counts by its own
// knockouts alone.
export function compareReads({
  description,
  saveRead,
  earlierRead,
  earlierCheck,
}: {
  readonly description: string;
  readonly saveRead: ComparedRead;
  readonly earlierRead: ComparedRead;
  readonly earlierCheck: KnockoutCheck | undefined;
}): ReadDifference {
  const askedLines = new Set(
    earlierRead.asks.flatMap((ask) => linesHolding(description, ask.quotes)),
  );
  const mustHaves = saveRead.asks.filter(
    ({ label }) => label === "critical" || label === "required",
  );
  return {
    mustHaveCount: mustHaves.length,
    missedMustHaves: mustHaves.filter(
      (ask) => !sharesLine(description, askedLines, ask.quotes),
    ).length,
    missedKnockouts: newKnockouts(
      description,
      saveRead,
      earlierRead,
      earlierCheck,
    ).length,
  };
}
