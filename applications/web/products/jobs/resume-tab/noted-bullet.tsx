"use client";

import { Button } from "@job-finder/design-system/button";
import { Chip } from "@job-finder/design-system/chip";
import { FloatingPanel } from "@job-finder/design-system/floating-panel";
import { ResumeText } from "@job-finder/design-system/resume-text";
import { StrengthDot } from "@job-finder/design-system/strength-dot";
import { Text } from "@job-finder/design-system/text";
import {
  createContext,
  type ReactNode,
  useContext,
  useId,
  useState,
} from "react";
import { useAskPanel } from "../anchored-panel/use-ask-panel";
import { PostingLines } from "../posting-asks/posting-lines";
import type { AskNote, BulletNotes } from "./bullet-notes";
import { AddNote } from "./owner-notes";
import type { ResumeNotes } from "./resume-notes";
import { SheetLines } from "./sheet-lines";
import styles from "./resume-tab.module.scss";

// The summary's card. A bullet's is keyed by the id of its wording.
const SUMMARY_KEY = "summary";

type Cards = Pick<
  ReturnType<typeof useAskPanel>,
  "openKey" | "triggerProps"
> & {
  readonly lines: ResumeNotes["lines"];
  readonly panelId: string;
};

const CardsContext = createContext<Cards | undefined>(undefined);

function CardAsk({ name, kind, label, verdict, lines }: AskNote) {
  return (
    <li className={styles.cardAsk}>
      <div className={styles.cardAskTop}>
        <div className={styles.cardAskName}>
          <Chip variant={kind}>{name}</Chip>
          <Text as="span" variant="small-muted">
            {label}
          </Text>
        </div>
        <Text as="span" variant="strong-small-body">
          {verdict}
        </Text>
      </div>
      <PostingLines lines={lines} />
    </li>
  );
}

function CardPart({
  heading,
  children,
}: {
  readonly heading: string;
  readonly children: ReactNode;
}) {
  return (
    <div className={styles.cardPart}>
      <Text as="h3" variant="strong-small-body" className={styles.words}>
        {heading}
      </Text>
      {children}
    </div>
  );
}

function Changes({ changes }: Pick<BulletNotes, "changes">) {
  return changes.length === 0 ? null : (
    <CardPart heading="Changed">
      {changes.map((change) => (
        <Text key={change} as="p" variant="small-body" className={styles.words}>
          {change}
        </Text>
      ))}
    </CardPart>
  );
}

// What the app says of a bullet. The words are the bank's, a model's and the
// posting's: text only, never markup (record 0004).
function BulletCard({ reason, asks, pickedOver, changes }: BulletNotes) {
  return (
    <>
      {reason === undefined ? null : (
        <Text as="p" variant="small-body" className={styles.words}>
          {reason}
        </Text>
      )}
      {asks.length === 0 ? null : (
        <ul className={styles.cardAsks}>
          {asks.map((ask) => (
            <CardAsk key={ask.askId} {...ask} />
          ))}
        </ul>
      )}
      {pickedOver === undefined ? null : (
        <CardPart heading="Picked over">
          <Text as="p" variant="small-body" className={styles.words}>
            {pickedOver.words}
          </Text>
          <Text as="p" variant="small-muted" className={styles.words}>
            {pickedOver.why}
          </Text>
        </CardPart>
      )}
      <Changes changes={changes} />
    </>
  );
}

type LineCardProps = Pick<ResumeNotes, "resumeId" | "lines"> & {
  readonly lineKey: string;
  // What was typed for each line and not sent, by the line's key.
  readonly unsentTexts: Map<string, string>;
  readonly onAdd: () => void;
};

// The card of one line: the box that writes a note on it, then what the app
// says of it, where it says anything (records 0151, 0160).
function LineCard({
  lineKey,
  resumeId,
  lines,
  unsentTexts,
  onAdd,
}: LineCardProps) {
  const bankBulletId = lineKey === SUMMARY_KEY ? undefined : Number(lineKey);
  const notes = bankBulletId === undefined ? undefined : lines[bankBulletId];
  return (
    <div className={styles.bulletCard}>
      <AddNote
        resumeId={resumeId}
        about={bankBulletId === undefined ? "summary" : "bullet"}
        bankBulletId={bankBulletId}
        label="Your note on this line"
        keptText={unsentTexts.get(lineKey)}
        onChange={(text) => unsentTexts.set(lineKey, text)}
        onSubmit={() => {
          unsentTexts.delete(lineKey);
          onAdd();
        }}
      />
      {notes === undefined ? null : <BulletCard {...notes} />}
    </div>
  );
}

// The lines under it share one card, so that one is open at a time. Each opening
// draws the card anew, and its box starts with the line's unsent text.
export function NotedLines({
  resumeId,
  lines,
  children,
}: Pick<ResumeNotes, "resumeId" | "lines"> & {
  readonly children: ReactNode;
}) {
  const panelId = useId();
  // Kept here, which outlives a card, and nowhere else.
  const [unsentTexts] = useState(() => new Map<string, string>());
  const { panel, panelProps, shownKey, openKey, opening, close, triggerProps } =
    useAskPanel();
  return (
    <CardsContext value={{ lines, panelId, openKey, triggerProps }}>
      {children}
      <FloatingPanel
        ref={panel}
        id={panelId}
        className={styles.linePanel}
        {...panelProps}
      >
        {shownKey === undefined ? null : (
          <LineCard
            key={opening}
            lineKey={shownKey}
            resumeId={resumeId}
            lines={lines}
            unsentTexts={unsentTexts}
            onAdd={close}
          />
        )}
      </FloatingPanel>
    </CardsContext>
  );
}

// A line of the sheet, which opens its card. `isDescribed` is for a line whose
// card says something of it.
function LineButton({
  lineKey,
  isDescribed = false,
  children,
}: {
  readonly lineKey: string;
  readonly isDescribed?: boolean;
  readonly children: ReactNode;
}) {
  const cards = useContext(CardsContext);
  if (cards === undefined) {
    return children;
  }
  const isOpen = lineKey === cards.openKey;
  return (
    <Button
      variant="line"
      {...cards.triggerProps(lineKey)}
      aria-expanded={isOpen}
      aria-describedby={isOpen && isDescribed ? cards.panelId : undefined}
    >
      {children}
    </Button>
  );
}

export function NotedSummary({ children }: { readonly children: ReactNode }) {
  return <LineButton lineKey={SUMMARY_KEY}>{children}</LineButton>;
}

// The word joiner keeps them on the line of the bullet's last word.
function Dots({ asks }: Pick<BulletNotes, "asks">) {
  return asks.length === 0 ? null : (
    <>
      {"\u2060"}
      <span className={styles.dots}>
        {asks.map(({ askId, kind, strength }) => (
          <span key={askId} className={styles.dot}>
            <StrengthDot kind={kind} strength={strength} />
          </span>
        ))}
      </span>
    </>
  );
}

// The dots of a bullet, and what they say for a screen reader.
function Proven({
  asks,
  spokenText,
}: Pick<BulletNotes, "asks" | "spokenText">) {
  return (
    <>
      <Dots asks={asks} />
      {spokenText === "" ? null : (
        <span className={styles.screenReaderOnly}>{` ${spokenText}`}</span>
      )}
    </>
  );
}

// A bullet's words, on the lines the PDF broke them into where they are kept.
// Where the app says something of it, its skills are marked, with one dot for
// each ask it proves or comes close to, said in words too.
export function NotedBullet({
  lineId,
  text,
  lines,
}: {
  readonly lineId: number;
  readonly text: string;
  readonly lines: readonly string[] | undefined;
}) {
  const notes = useContext(CardsContext)?.lines[lineId];
  return (
    <LineButton lineKey={String(lineId)} isDescribed={notes !== undefined}>
      <ResumeText
        as="span"
        variant="body"
        isPaged={lines !== undefined}
        className={styles.listText}
      >
        <SheetLines
          lines={lines}
          pieces={notes?.pieces ?? [{ text, tone: undefined }]}
          after={notes === undefined ? undefined : <Proven {...notes} />}
        />
      </ResumeText>
    </LineButton>
  );
}
