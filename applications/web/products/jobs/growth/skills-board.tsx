"use client";

import { Button } from "@job-finder/design-system/button";
import { Card } from "@job-finder/design-system/card";
import { Text } from "@job-finder/design-system/text";
import { Tile, type TileBoxes } from "@job-finder/design-system/tile";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { CountLine } from "../skill-tiles/count-line";
import {
  type TileContext,
  TileGroup,
  useOpenTile,
} from "../skill-tiles/tile-groups";
import { TilePanel } from "../skill-tiles/tile-panel";
import tileStyles from "../skill-tiles/skill-tiles.module.scss";
import { clearSkill } from "./clear-skill-action";
import type { RankedSkill } from "./growth-ranking";
import styles from "./growth.module.scss";

// What the browser draws a skill from: its postings' text stays on the server
// but for the lines already drawn.
export type ShownSkill = {
  readonly key: string;
  readonly kind: RankedSkill["kind"];
  readonly name: string;
  // What Clear sends.
  readonly clearedName: string;
  readonly spokenName: string;
  // Only a large tile has boxes.
  readonly boxes: TileBoxes | undefined;
  readonly dots: ReactNode;
  readonly details: ReactNode;
};

export type ShownGroup = {
  readonly kind: RankedSkill["kind"];
  readonly title: string;
  readonly large: readonly ShownSkill[];
  readonly small: readonly ShownSkill[];
};

export type ShownSkills =
  // Said alone on a card.
  | { readonly kind: "message"; readonly text: string }
  | {
      readonly kind: "tiles";
      readonly jobCount: number;
      // The words after the count.
      readonly countWords: string;
      readonly dotKey: ReactNode;
      readonly groups: readonly ShownGroup[];
    };

// After a Clear the focus goes to the first line, or to the card that stands in
// its place, once the skill's tile is gone.
function useFocusAfterClear(shown: ShownSkills) {
  const target = useRef<HTMLElement>(null);
  const setTarget = useCallback((element: HTMLElement | null) => {
    target.current = element;
  }, []);
  const [clearedKey, setClearedKey] = useState<string>();
  const isStillListed =
    shown.kind === "tiles" &&
    shown.groups.some(({ large, small }) =>
      [...large, ...small].some(({ key }) => key === clearedKey),
    );
  const isGone = clearedKey !== undefined && !isStillListed;
  useEffect(() => {
    if (isGone) {
      target.current?.focus();
    }
  }, [isGone]);
  return { setTarget, setClearedKey };
}

function ClearSkill({
  skill: { key, kind, clearedName },
  nameId,
  onClear,
}: {
  readonly skill: ShownSkill;
  readonly nameId: string;
  readonly onClear: (key: string) => void;
}) {
  const onSubmit = useCallback(() => {
    onClear(key);
  }, [key, onClear]);
  return (
    <form action={clearSkill} className={styles.clear} onSubmit={onSubmit}>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="name" value={clearedName} />
      <Button variant="text" type="submit" aria-describedby={nameId}>
        Clear
      </Button>
    </form>
  );
}

// How the tiles and the open panel are drawn.
function drawingOfSkills(
  id: string,
  onClose: () => void,
  onClear: (key: string) => void,
): Pick<TileContext<ShownSkill>, "tileOf" | "panelOf"> {
  return {
    tileOf: (skill, buttonProps) => (
      <Tile
        key={skill.key}
        name={skill.name}
        dots={skill.dots}
        boxes={skill.boxes}
        aria-label={skill.spokenName}
        {...buttonProps}
      />
    ),
    panelOf: (skill) => (
      <TilePanel
        key="panel"
        id={id}
        name={skill.name}
        onClose={onClose}
        action={(nameId) => (
          <ClearSkill skill={skill} nameId={nameId} onClear={onClear} />
        )}
      >
        {skill.details}
      </TilePanel>
    ),
  };
}

type TilesBoardProps = {
  readonly shown: Extract<ShownSkills, { readonly kind: "tiles" }>;
  // Takes the first line, where the focus goes after a Clear.
  readonly setTarget: (element: HTMLElement | null) => void;
  readonly onClear: (key: string) => void;
};

// The first line and the key, the tiles and which panel is open. Nothing of it
// is in the address.
function TilesBoard({ shown, setTarget, onClear }: TilesBoardProps) {
  const { open, press, closeAndReturn } = useOpenTile();
  const panelId = useId();
  const context: TileContext<ShownSkill> = {
    open,
    panelId,
    press,
    ...drawingOfSkills(panelId, closeAndReturn, onClear),
  };
  return (
    <div className={tileStyles.board}>
      <div className={styles.head}>
        <CountLine
          count={shown.jobCount}
          words={shown.countWords}
          ref={setTarget}
          tabIndex={-1}
        />
        {shown.dotKey}
      </div>
      {shown.groups.map((group) => (
        <TileGroup key={group.kind} {...group} context={context} />
      ))}
    </div>
  );
}

// The tiles, or the card that stands in their place. It stays through a Clear,
// so that it can say where the focus goes.
export function SkillsBoard({ shown }: { readonly shown: ShownSkills }) {
  const { setTarget, setClearedKey } = useFocusAfterClear(shown);
  if (shown.kind === "tiles") {
    return (
      <TilesBoard shown={shown} setTarget={setTarget} onClear={setClearedKey} />
    );
  }
  return (
    <Card
      as="div"
      ref={setTarget}
      tabIndex={-1}
      className={tileStyles.focusTarget}
    >
      <Text as="p" variant="small-body" className={tileStyles.words}>
        {shown.text}
      </Text>
    </Card>
  );
}
