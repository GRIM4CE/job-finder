import { Card } from "@job-finder/design-system/card";
import { Text } from "@job-finder/design-system/text";
import { RetryLine } from "../retry-line/retry-line";
import { AskTags } from "./ask-tags";
import type { AsksState } from "./asks-state";
import { retryPostingRead } from "./retry-posting-read-action";
import styles from "./posting-asks.module.scss";

type ListedAsks = Extract<AsksState, { kind: "asks" }>;

// The names are model output from untrusted posting text (record 0004): text
// only, never markup.
function AskRows({ rows, mentioned }: ListedAsks) {
  const mentionedClassName =
    rows.length === 0
      ? styles.mentioned
      : `${styles.mentioned} ${styles.divided}`;
  return (
    <>
      <AskTags rows={rows} />
      {mentioned.length === 0 ? null : (
        <Text as="p" variant="hint" className={mentionedClassName}>
          {`Only mentioned: ${mentioned.join(", ")}`}
        </Text>
      )}
    </>
  );
}

type AsksCardProps = {
  readonly state: AsksState;
  readonly postingId: number;
};

export function AsksCard({ state, postingId }: AsksCardProps) {
  return (
    <Card className={styles.card} aria-labelledby="job-asks">
      <Text
        as="h2"
        variant="section-heading"
        id="job-asks"
        className={styles.heading}
      >
        What they ask for
      </Text>
      {state.kind === "message" ? (
        <RetryLine
          text={state.text}
          isBad={state.isBad}
          retry={
            state.canRetry
              ? {
                  action: retryPostingRead,
                  name: "postingId",
                  value: postingId,
                }
              : undefined
          }
          className={styles.message}
        />
      ) : (
        <AskRows {...state} />
      )}
    </Card>
  );
}
