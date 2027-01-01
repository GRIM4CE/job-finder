"use client";

import { Button } from "@job-finder/design-system/button";
import { Text } from "@job-finder/design-system/text";
import { useContext } from "react";
import { LeavingCardContext } from "../new-posting-card/card-parts";
import { neverShowJob } from "../new-posting-card/never-show-action";
import styles from "./company-applications.module.scss";

export function DismissedBeforeLine({
  postingId,
  text,
}: {
  readonly postingId: number;
  readonly text: string;
}) {
  const leavingWith = useContext(LeavingCardContext);
  return (
    <form action={leavingWith(neverShowJob)}>
      <input type="hidden" name="postingId" value={postingId} />
      <Text as="p" variant="faint-note" className={styles.line}>
        {`${text} `}
        <Button
          variant="inline-text"
          type="submit"
          className={styles.neverShow}
        >
          Never show again
        </Button>
      </Text>
    </form>
  );
}
