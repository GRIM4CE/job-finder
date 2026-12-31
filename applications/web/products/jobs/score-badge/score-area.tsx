import type { ReactNode } from "react";
import { Badge } from "@job-finder/design-system/badge";
import { Text } from "@job-finder/design-system/text";
import styles from "../posting-details/posting-card.module.scss";
import { ScoreBadge } from "./score-badge";
import { scorePostingNow } from "./score-posting-action";
import type { CardScore } from "./score-state";

// The badge, "Waiting", or the button that makes the score. Any job can have
// one, saved or not.
export function ScoreArea({
  score,
  postingId,
}: {
  readonly score: CardScore;
  readonly postingId: number;
}) {
  if (score.kind === "scored") {
    return (
      <ScoreBadge
        canDo={score.canDo}
        wantIt={score.wantIt}
        worthApplying={score.worthApplying}
      />
    );
  }
  if (score.kind === "not-scored") {
    return (
      <form action={scorePostingNow} className={styles.formless}>
        <input type="hidden" name="postingId" value={postingId} />
        <Badge as="button" tone="action" type="submit">
          Score
        </Badge>
      </form>
    );
  }
  return <Badge tone="waiting">Waiting</Badge>;
}

// The line that says why a job has no score; undefined when it needs none.
export function scoreNoteOf(score: CardScore): ReactNode {
  if (score.kind === "not-scored") {
    return (
      <Text as="p" variant="hint" className={styles.note}>
        <Text as="span" variant="hint-bad">
          Not scored.
        </Text>
        {score.reason === undefined ? "" : ` ${score.reason}`}
      </Text>
    );
  }
  if (score.kind === "waiting" && score.note !== undefined) {
    return (
      <Text as="p" variant="hint" className={styles.note}>
        {score.note}
      </Text>
    );
  }
  return undefined;
}
