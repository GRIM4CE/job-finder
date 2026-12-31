"use client";

import { Button } from "@job-finder/design-system/button";
import { Text } from "@job-finder/design-system/text";
import { Tile } from "@job-finder/design-system/tile";
import type { SkillRating } from "@job-finder/resume-building/skill-ratings";
import { type ReactNode, useId, useRef, useState } from "react";
import { CountLine } from "../skill-tiles/count-line";
import {
  type TileContext,
  TileGroup,
  useOpenTile,
} from "../skill-tiles/tile-groups";
import { FilterRows } from "./filter-rows";
import type { PanelLine } from "./posting-lines";
import {
  jobsLeftOf,
  MOST_LINES,
  NO_MATCH_TEXT,
  type ShownFilter,
} from "./profile-filters";
import { tileRatingOf } from "./rating-words";
import { SkillPanel } from "./skill-panel";
import {
  askingLineOf,
  type BoardSkill,
  type BoardTile,
  boardLineWordsOf,
  type LargeBoardTile,
  type TileBoard,
  tileBoardOf,
} from "./tile-board";
import { useFilterChoice } from "./use-filter-choice";
import tileStyles from "../skill-tiles/skill-tiles.module.scss";
import styles from "./improve-resume.module.scss";

type PanelSkill = BoardSkill & {
  readonly lines: readonly PanelLine[];
  readonly rating: SkillRating | undefined;
};

type ListContext = TileContext<BoardTile | LargeBoardTile>;

// The panel's lines are from the jobs left.
function linesLeftOf(
  lines: readonly PanelLine[],
  leftIds: ReadonlySet<number>,
): PanelLine[] {
  return lines
    .filter(({ postingId }) => leftIds.has(postingId))
    .slice(0, MOST_LINES);
}

// How the tiles and the open panel are drawn, from each one's skill.
function drawingOfSkills(
  skills: readonly PanelSkill[],
  leftIds: readonly number[],
  id: string,
  onClose: () => void,
): Pick<ListContext, "tileOf" | "panelOf"> {
  const byKey = new Map(skills.map((skill) => [skill.key, skill]));
  // A tile keeps its name whatever shows, so that it moves to its new place.
  const places = new Map(skills.map((skill, place) => [skill.key, place]));
  const left = new Set(leftIds);
  return {
    tileOf: (tile, buttonProps) => {
      const boxes = "boxes" in tile ? tile.boxes : undefined;
      // Only a large tile shows its rating.
      const rating = boxes && byKey.get(tile.key)?.rating;
      return (
        <Tile
          key={tile.key}
          name={tile.name}
          share={tile.share}
          boxes={boxes}
          rating={rating && tileRatingOf(rating)}
          motionName={`skill-tile-${String(places.get(tile.key))}`}
          {...buttonProps}
        />
      );
    },
    panelOf: ({ key, name, jobCount }) => (
      <SkillPanel
        key="panel"
        id={id}
        name={name}
        askingLine={askingLineOf(jobCount, leftIds.length)}
        rating={byKey.get(key)?.rating}
        lines={linesLeftOf(byKey.get(key)?.lines ?? [], left)}
        onClose={onClose}
      />
    ),
  };
}

// How many jobs the tiles are of, or that the filters leave none.
function JobCountLine({ count }: { readonly count: number }) {
  return count === 0 ? (
    <Text as="p" variant="small-body" className={tileStyles.words}>
      {NO_MATCH_TEXT}
    </Text>
  ) : (
    <CountLine count={count} words={boardLineWordsOf(count)} />
  );
}

// The filters and their line, the count, and under it the key to the ratings.
function BoardHead({
  countedCount,
  filterLine,
  ratingKey,
  ...rows
}: Pick<SkillBoardProps, "filterLine" | "ratingKey"> &
  Parameters<typeof FilterRows>[0] & { readonly countedCount: number }) {
  return (
    <div className={styles.head}>
      <FilterRows {...rows} />
      {filterLine}
      <div aria-live="polite">
        <JobCountLine count={countedCount} />
      </div>
      {ratingKey}
    </div>
  );
}

function EverythingButton({
  isShowingEverything,
  onToggle,
}: {
  readonly isShowingEverything: boolean;
  readonly onToggle: () => void;
}) {
  return (
    <Button variant="text" className={styles.showAll} onClick={onToggle}>
      {isShowingEverything ? "Show the most asked for" : "Show everything"}
    </Button>
  );
}

type SkillBoardProps = {
  readonly skills: readonly PanelSkill[];
  readonly countedPostingIds: readonly number[];
  readonly filters: readonly ShownFilter[];
  // What stands under the filters while they are worked out, or once that
  // failed.
  readonly filterLine: ReactNode;
  // The key to the ratings and what stands under it. Undefined with no copy of
  // the resume bank.
  readonly ratingKey: ReactNode;
};

// The filters pressed, the panel that is open and whether everything shows.
// Nothing of it is in the address.
function useBoardState() {
  const [isShowingEverything, setIsShowingEverything] = useState(false);
  const tiles = useOpenTile();
  const boardRef = useRef<HTMLDivElement>(null);
  const filterChoice = useFilterChoice(() => {
    if (boardRef.current !== null) {
      tiles.follow(boardRef.current);
    }
  });
  return {
    ...tiles,
    ...filterChoice,
    boardRef,
    isShowingEverything,
    setIsShowingEverything,
  };
}

// "Show everything" and back. Hiding the small tiles closes the panel of one.
function everythingToggleOf(
  state: ReturnType<typeof useBoardState>,
  board: TileBoard,
): () => void {
  const { open, isShowingEverything } = state;
  return () => {
    const isSmallOpen = board.groups.some(({ small }) =>
      small.some(({ key }) => key === open?.key),
    );
    if (isShowingEverything && isSmallOpen) {
      state.close();
    }
    state.setIsShowingEverything(!isShowingEverything);
  };
}

export function SkillBoard(props: SkillBoardProps) {
  const { skills, countedPostingIds, filters } = props;
  const state = useBoardState();
  const { open, isShowingEverything, pressed } = state;
  const panelId = useId();
  const leftIds = jobsLeftOf(filters, pressed, countedPostingIds);
  const board = tileBoardOf(skills, leftIds, isShowingEverything);
  const toggleEverything = everythingToggleOf(state, board);
  const context: ListContext = {
    open,
    panelId,
    press: state.press,
    ...drawingOfSkills(skills, leftIds, panelId, state.closeAndReturn),
  };
  return (
    <div
      ref={state.boardRef}
      className={`${tileStyles.board} ${styles.filtered}`}
    >
      <BoardHead
        countedCount={board.countedCount}
        filters={filters}
        pressed={pressed}
        onPress={state.pressFilter}
        filterLine={props.filterLine}
        ratingKey={props.ratingKey}
      />
      {board.groups.map((group) => (
        <TileGroup key={group.group} {...group} context={context} />
      ))}
      {board.hasSmallTiles ? (
        <EverythingButton
          isShowingEverything={isShowingEverything}
          onToggle={toggleEverything}
        />
      ) : null}
    </div>
  );
}
