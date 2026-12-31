import { RetryLine } from "../retry-line/retry-line";
import tileStyles from "../skill-tiles/skill-tiles.module.scss";

// Whether a task is still to do the work, or none is left to do it.
export type MissingState = "being_made" | "failed";

// What stands in place of work a task is still to do, with Retry once it has
// failed. The status is there before and after a press of Retry, so the change
// of its words is said.
export function MissingLine({
  state,
  words,
  retry,
}: {
  readonly state: MissingState;
  readonly words: Readonly<Record<MissingState, string>>;
  readonly retry: () => Promise<void>;
}) {
  const isFailed = state === "failed";
  return (
    <div role="status">
      <RetryLine
        text={words[state]}
        isBad={isFailed}
        retry={isFailed ? { action: retry } : undefined}
        className={tileStyles.words}
      />
    </div>
  );
}
