"use client";

import { ChipButton } from "@job-finder/design-system/chip-button";
import { FloatingPanel } from "@job-finder/design-system/floating-panel";
import { Text } from "@job-finder/design-system/text";
import { useId } from "react";
import type { AsksState, AskTag } from "./asks-state";
import styles from "./posting-asks.module.scss";
import { PostingLines } from "./posting-lines";
import { TAG_MARK, useAskPanel } from "../anchored-panel/use-ask-panel";

type AskRows = Extract<AsksState, { kind: "asks" }>["rows"];

// Two conditions can read alike, so a tag's place in its row is in its key.
function keyOf(label: string, { kind, name }: AskTag, place: number): string {
  return `${label}-${String(place)}-${kind}-${name}`;
}

// For a warning that only the second check found, which has no line.
const NO_LINE_TEXT =
  "A second check found this in the posting, but not the exact line.";

type TagRowProps = {
  readonly label: string;
  readonly tags: readonly AskTag[];
  readonly panelId: string;
  readonly openKey: string | undefined;
  readonly toggle: (key: string, button: HTMLButtonElement) => void;
};

function TagRow({ label, tags, panelId, openKey, toggle }: TagRowProps) {
  return (
    <div className={styles.row}>
      <Text as="h3" variant="strong-small-body" className={styles.label}>
        {label}
      </Text>
      <ul className={styles.tags} aria-label={label}>
        {tags.map((tag, place) => {
          const key = keyOf(label, tag, place);
          const isOpen = key === openKey;
          return (
            <li key={key} className={styles.tag}>
              <ChipButton
                {...TAG_MARK}
                variant={tag.kind}
                isOpen={isOpen}
                aria-describedby={isOpen ? panelId : undefined}
                onClick={(event) => {
                  toggle(key, event.currentTarget);
                }}
              >
                {tag.kind === "warning" ? (
                  <span className={styles.spokenWord}>Warning: </span>
                ) : null}
                {tag.name}
              </ChipButton>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// The rows of tags, and the one card that shows the open tag's lines.
export function AskTags({ rows }: { readonly rows: AskRows }) {
  const panelId = useId();
  const { panel, shownKey, openKey, toggle } = useAskPanel();
  const shown = rows
    .flatMap(({ label, tags }) =>
      tags.map((tag, place) => ({ key: keyOf(label, tag, place), tag })),
    )
    .find(({ key }) => key === shownKey);
  return (
    <>
      {rows.map(({ label, tags }) => (
        <TagRow
          key={label}
          label={label}
          tags={tags}
          panelId={panelId}
          openKey={openKey}
          toggle={toggle}
        />
      ))}
      <FloatingPanel ref={panel} id={panelId}>
        {shown === undefined ? null : (
          <PostingLines
            key={shownKey}
            lines={shown.tag.lines}
            emptyText={NO_LINE_TEXT}
          />
        )}
      </FloatingPanel>
    </>
  );
}
