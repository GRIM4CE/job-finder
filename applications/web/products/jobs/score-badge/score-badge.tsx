"use client";

import { Badge } from "@job-finder/design-system/badge";
import { Text } from "@job-finder/design-system/text";
import { scoreBand } from "@job-finder/posting-scoring/score-band";
import { useId } from "react";
import styles from "./score-badge.module.scss";
import { useScorePopover } from "./use-score-popover";

const TONE_OF_BAND = {
  green: "good",
  gray: "middling",
  red: "bad",
} as const;

type ScoreBadgeProps = {
  readonly canDo: number;
  readonly wantIt: number;
  readonly worthApplying: number;
};

function Row({ name, value }: { name: string; value: number }) {
  return (
    <div className={styles.row}>
      <dt>
        <Text as="span" variant="body">
          {name}
        </Text>
      </dt>
      <dd className={styles.value}>
        <Text as="span" variant="strong-body">
          {String(value)}
        </Text>
      </dd>
    </div>
  );
}

export function ScoreBadge({ canDo, wantIt, worthApplying }: ScoreBadgeProps) {
  const popoverId = useId();
  const popover = useScorePopover();
  return (
    <div
      ref={popover.wrapper}
      className={styles.wrapper}
      onPointerEnter={popover.onPointerEnter}
      onPointerLeave={popover.onPointerLeave}
    >
      <Badge
        as="button"
        tone={TONE_OF_BAND[scoreBand(worthApplying)]}
        aria-label={`Worth applying ${String(worthApplying)}. Show the three scores.`}
        aria-expanded={popover.isOpen}
        aria-controls={popoverId}
        onClick={popover.togglePin}
      >
        {String(worthApplying)}
      </Badge>
      <div id={popoverId} className={styles.popover} hidden={!popover.isOpen}>
        <dl className={styles.rows}>
          <Row name="Can do" value={canDo} />
          <Row name="Want it" value={wantIt} />
          <Row name="Worth applying" value={worthApplying} />
        </dl>
      </div>
    </div>
  );
}
