"use client";

import { Button } from "@job-finder/design-system/button";
import type { ReactNode } from "react";
import styles from "../posting-details/posting-card.module.scss";
import { markReturn } from "../views/list-place";
import { dismissFromPage, saveFromPage } from "./page-decision-actions";

// What a saved job's status select is, for a job that is not saved. The
// children are the hidden fields that say where to go next.
export function PageDecision({
  postingId,
  children,
}: {
  readonly postingId: number;
  readonly children: ReactNode;
}) {
  return (
    <form className={styles.formless}>
      <input type="hidden" name="postingId" value={postingId} />
      {children}
      <Button
        variant="secondary"
        type="submit"
        formAction={dismissFromPage}
        onClick={markReturn}
      >
        Dismiss
      </Button>
      <Button variant="primary" type="submit" formAction={saveFromPage}>
        Save
      </Button>
    </form>
  );
}
