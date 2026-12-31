import type { Instruction } from "@job-finder/database/deep-read-queries";

// Each text once: every how-to-apply line, then every suspicious one, in the
// saved order. A text saved as both kinds is only suspicious.
export function instructionLinesOf(
  instructions: string | null | undefined,
): readonly Instruction[] {
  const saved = JSON.parse(instructions ?? "[]") as readonly Instruction[];
  const textsOf = (wanted: Instruction["kind"]) =>
    new Set(
      saved.filter(({ kind }) => kind === wanted).map(({ quote }) => quote),
    );
  const suspicious = textsOf("suspicious");
  const lines = (kind: Instruction["kind"], quotes: readonly string[]) =>
    quotes.map((quote) => ({ kind, quote }));
  return [
    ...lines(
      "how_to_apply",
      [...textsOf("how_to_apply")].filter((quote) => !suspicious.has(quote)),
    ),
    ...lines("suspicious", [...suspicious]),
  ];
}
