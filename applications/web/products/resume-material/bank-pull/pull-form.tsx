"use client";

import { Button } from "@job-finder/design-system/button";
import { Text } from "@job-finder/design-system/text";
import { useActionState } from "react";
import { pullBank } from "./pull-bank-action";
import { pullLineOf } from "./pull-words";
import styles from "./bank-pull-section.module.scss";

export function PullForm() {
  const [outcome, pull, isPulling] = useActionState(pullBank, undefined);
  const line =
    outcome === undefined || isPulling ? undefined : pullLineOf(outcome);
  return (
    <form action={pull} className={styles.pull}>
      <Button variant="secondary" type="submit" disabled={isPulling}>
        {isPulling ? "Pulling" : "Pull"}
      </Button>
      {/* Always there, so that a screen reader says each new line. */}
      <div role="status">
        {line === undefined ? undefined : (
          <Text
            as="p"
            variant={line.isFailure ? "error" : "small-muted"}
            className={styles.line}
          >
            {line.text}
          </Text>
        )}
      </div>
    </form>
  );
}
