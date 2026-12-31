// The bullet of a built resume that comes nearest to one of its asks, for the
// Gaps card and Growth. No database.
import type { BuiltResume, BuiltResumeBullet } from "./resume-queries.ts";

export type NearBullet =
  // A line on the page, with its words.
  | { readonly placement: "page"; readonly words: string }
  // The ask's missed row, whose words are worked out from its wording.
  | { readonly placement: "missed"; readonly row: BuiltResumeBullet };

// The line on the page that matches the ask, and else its missed row. A line's
// first row is of its own ask.
export function nearBulletOf(
  askId: number,
  { content, bullets }: Pick<BuiltResume, "content" | "bullets">,
): NearBullet | undefined {
  const onPage = bullets.filter(({ placement }) => placement === "page");
  const nearIds = new Set(
    onPage
      .filter((row) => row.ask_id === askId)
      .map((row) => row.bank_bullet_id),
  );
  // In the page's order.
  const near = [...content.jobs, ...content.projects]
    .flatMap(({ lines }) => lines)
    .filter(({ bankBulletId }) => nearIds.has(bankBulletId));
  const own = near.find(
    ({ bankBulletId }) =>
      onPage.find((row) => row.bank_bullet_id === bankBulletId)?.ask_id ===
      askId,
  );
  const line = own ?? near.at(0);
  if (line !== undefined) {
    return { placement: "page", words: line.text };
  }
  const missed = bullets.find(
    (row) => row.placement === "missed" && row.ask_id === askId,
  );
  return missed === undefined
    ? undefined
    : { placement: "missed", row: missed };
}
