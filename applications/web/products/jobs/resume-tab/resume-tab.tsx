import type { ResumeLayout } from "@job-finder/database/resume-layout-queries";
import { Card } from "@job-finder/design-system/card";
import { Link } from "@job-finder/design-system/link";
import { ProgressBar } from "@job-finder/design-system/progress-bar";
import { Text } from "@job-finder/design-system/text";
import { serverTimeZone } from "@job-finder/utilities/time-formatting";
import { RouteLink } from "../../../layout/route-link";
import { withFullSize, withNotes } from "../views/page-number";
import { BuildStatusLine } from "./build-status-line";
import { GapsCard } from "./gaps-card";
import { JobDetailsButton, type ResumeFacts } from "./job-details-button";
import {
  isRebuilding,
  type NewestBuild,
  sheetNotesOf,
} from "./rebuild-link-state";
import type { ResumeGaps } from "./resume-gaps";
import type { ResumeNotes } from "./resume-notes";
import { ResumePaper } from "./resume-paper";
import { type ResumeReview, ReviewCard } from "./review-card";
import { type ResumeTabState, statusLineOf } from "./resume-tab-state";
import { sheetMissesOf } from "./sheet-misses";
import { StartResumeButton } from "./start-resume-button";
import styles from "./resume-tab.module.scss";

// The posting is read, then the bullets are picked. The bar fills a third for
// the step under way and each before it.
const BAR_PARTS = 3;
const BUILD_STEPS = 2;
const HEADING_ID = "job-resume";

// The card's looks of a title, as this tab draws them.
const STOPPED_TITLE_VARIANTS = {
  "status-bad": "heading-bad",
  "strong-small-body": "heading",
} as const;

type Unbuilt = Extract<ResumeTabState, { hasCopy: boolean }>;

type Building = Extract<ResumeTabState, { kind: "building" }>;

// A build that failed or was skipped.
type Stopped = Extract<ResumeTabState, { buttonText: string }>;

export type ResumeTabProps = {
  readonly state: ResumeTabState;
  readonly savedJobId: number;
  // What the Gaps card says. Undefined with no built resume.
  readonly gaps: ResumeGaps | undefined;
  // What the Review card shows of the built resume. Undefined with no card.
  readonly review: ResumeReview | undefined;
  // The newest build of any state. Undefined with none.
  readonly newest: NewestBuild | undefined;
  // The built resume can be rebuilt: a build today would be made from
  // something else, and the job is not applied to.
  readonly isOutOfDate: boolean;
  // The number for a built resume's header.
  readonly phone: string | undefined;
  // How the built resume's PDF set its text. Undefined with none kept.
  readonly layout: ResumeLayout | undefined;
  // Where the built resume's PDF is. Undefined for a resume with none.
  readonly pdfHref: string | undefined;
  // What "Copy job details" copies.
  readonly facts: ResumeFacts;
  // The address that shows the resume alone on a phone, and the tab's.
  readonly openHref: string;
  readonly tabHref: string;
  // The address is the one that shows the resume alone.
  readonly isOpen: boolean;
  // The address asks for the sheet at the size it prints, and it has one.
  readonly isFullSize: boolean;
  // The address has `notes=on`, which the resume may have nothing to show for.
  readonly hasNotesAsked: boolean;
  // "off" for a resume whose notes can be turned on, undefined for one with
  // none to show.
  readonly notes: ResumeNotes | "off" | undefined;
};

function BuildingLines({ step, startedText }: Building) {
  return (
    <>
      <ProgressBar
        value={step}
        max={BAR_PARTS}
        label="Resume build"
        valueText={`Step ${String(step)} of ${String(BUILD_STEPS)}`}
        className={styles.bar}
      />
      <Text as="p" variant="small-muted" className={styles.line}>
        {startedText}
      </Text>
    </>
  );
}

function NextStep({
  kind,
  savedJobId,
}: Pick<Unbuilt, "kind"> & Pick<ResumeTabProps, "savedJobId">) {
  if (kind === "no-bank") {
    return (
      <Link as={RouteLink} variant="navigation" href="/settings/bank-pull">
        Bank pull
      </Link>
    );
  }
  return (
    <StartResumeButton
      savedJobId={savedJobId}
      isBudgetIgnored={false}
      variant="primary"
    >
      Build resume
    </StartResumeButton>
  );
}

function StoppedLines({
  state,
  savedJobId,
}: Pick<ResumeTabProps, "savedJobId"> & { readonly state: Stopped }) {
  return (
    <div className={`${styles.unbuilt} ${styles.stopped}`}>
      <div>
        <Text
          as="p"
          variant={STOPPED_TITLE_VARIANTS[state.titleVariant]}
          className={styles.words}
        >
          {state.title}
        </Text>
        <Text
          as="p"
          variant="small-muted"
          className={`${styles.words} ${styles.reason}`}
        >
          {state.reason}
        </Text>
      </div>
      <StartResumeButton
        savedJobId={savedJobId}
        isBudgetIgnored={state.isBudgetIgnored}
        variant="primary"
      >
        {state.buttonText}
      </StartResumeButton>
    </div>
  );
}

function UnbuiltLines({
  state,
  savedJobId,
  facts,
}: Pick<ResumeTabProps, "savedJobId" | "facts"> & {
  readonly state: Unbuilt;
}) {
  return (
    <div className={styles.unbuilt}>
      <Text as="p" variant="body" className={styles.words}>
        {state.text}
      </Text>
      <div className={styles.actions}>
        <NextStep kind={state.kind} savedJobId={savedJobId} />
        {state.hasCopy ? <JobDetailsButton facts={facts} /> : null}
      </div>
    </div>
  );
}

// A plain link, so that Next.js never fetches the file ahead of a press.
function DownloadPdf({ href }: { readonly href: string | undefined }) {
  return href === undefined ? null : (
    <Link variant="primary-button" href={href}>
      Download PDF
    </Link>
  );
}

// What stands under the sheet's lines while the notes are on.
function missesOf(review: ResumeTabProps["review"]) {
  return sheetMissesOf(
    review?.findings ?? [],
    review?.ownerNotes ?? [],
    serverTimeZone(),
  );
}

type BuiltLinesProps = Pick<
  ResumeTabProps,
  | "phone"
  | "layout"
  | "pdfHref"
  | "openHref"
  | "isOpen"
  | "isFullSize"
  | "notes"
  | "newest"
  | "review"
> &
  Extract<ResumeTabState, { kind: "built" }>;

// On a phone the tab has a button to the resume, and the sheet is at that
// button's address. A laptop shows the sheet at both.
function BuiltLines({
  content,
  phone,
  layout,
  pdfHref,
  openHref,
  isOpen,
  isFullSize,
  notes,
  newest,
  review,
}: BuiltLinesProps) {
  const sheetNotes = sheetNotesOf(notes, isRebuilding(newest));
  const misses = sheetNotes && missesOf(review);
  return (
    <>
      {isOpen ? null : (
        <div className={styles.view}>
          <Link as={RouteLink} variant="secondary-button" href={openHref}>
            View resume
          </Link>
          <DownloadPdf href={pdfHref} />
        </div>
      )}
      <ResumePaper
        content={content}
        phone={phone}
        layout={layout}
        notes={sheetNotes}
        misses={misses}
        className={[
          styles.sheet,
          isOpen ? "" : styles.laptopOnly,
          isFullSize ? styles.fullSizeSheet : "",
        ].join(" ")}
      />
    </>
  );
}

function CardBody({ state, ...props }: ResumeTabProps) {
  if (state.kind === "built") {
    return <BuiltLines {...state} {...props} />;
  }
  if (state.kind === "building") {
    return <BuildingLines {...state} />;
  }
  return "buttonText" in state ? (
    <StoppedLines state={state} {...props} />
  ) : (
    <UnbuiltLines state={state} {...props} />
  );
}

// Its place is kept and it is not shown while the resume is rebuilt.
function HideNotes({
  openHref,
  newest,
}: Pick<ResumeTabProps, "openHref" | "newest">) {
  return (
    <Text
      as="span"
      variant="small-body"
      className={
        isRebuilding(newest)
          ? `${styles.phoneOnly} ${styles.emptied}`
          : styles.phoneOnly
      }
    >
      <Link
        as={RouteLink}
        variant="navigation"
        href={openHref}
        shouldScroll={false}
      >
        Hide notes
      </Link>
    </Text>
  );
}

// The address of the tab as it is shown.
function shownHrefOf({
  isOpen,
  openHref,
  tabHref,
}: Pick<ResumeTabProps, "isOpen" | "openHref" | "tabHref">): string {
  return isOpen ? openHref : tabHref;
}

// To the resume alone at the size it prints, and back. The notes stay as the
// address has them.
function SizeLink(
  props: Pick<
    ResumeTabProps,
    "isOpen" | "openHref" | "tabHref" | "isFullSize" | "hasNotesAsked"
  >,
) {
  const { isFullSize, hasNotesAsked } = props;
  const shown = shownHrefOf(props);
  const fitted = hasNotesAsked ? withNotes(shown) : shown;
  return (
    <Link
      as={RouteLink}
      variant="secondary-button"
      href={isFullSize ? fitted : withFullSize(fitted)}
      shouldScroll={false}
    >
      {isFullSize ? "Fit" : "Full size"}
    </Link>
  );
}

// The row is always there, so that the heading a press focused stays the same
// element when Download PDF comes. A phone turns the lone sheet's notes off here.
function CardHeading(props: ResumeTabProps) {
  const { isOpen, notes, openHref, newest, pdfHref, layout } = props;
  const heading = (
    <Text
      as="h2"
      variant="section-heading"
      id={HEADING_ID}
      tabIndex={-1}
      className={styles.words}
    >
      Resume
    </Text>
  );
  return (
    <div className={styles.headingRow}>
      {heading}
      {isOpen && sheetNotesOf(notes, false) !== undefined ? (
        <HideNotes openHref={openHref} newest={newest} />
      ) : null}
      {pdfHref === undefined ? null : (
        <div className={`${styles.laptopOnly} ${styles.headingDownload}`}>
          {layout === undefined ? null : <SizeLink {...props} />}
          <DownloadPdf href={pdfHref} />
        </div>
      )}
    </div>
  );
}

function ResumeTabCard(props: ResumeTabProps) {
  return (
    <Card className={styles.card} aria-labelledby={HEADING_ID}>
      <CardHeading {...props} />
      <BuildStatusLine
        words={statusLineOf(props.state.kind)}
        isSeen={props.state.kind === "building"}
        variant="body"
        className={styles.line}
      />
      <CardBody {...props} />
    </Card>
  );
}

// The cards beside a built resume, which a phone leaves out when the resume
// stands alone.
function SideCards({
  gaps,
  isUnderWay,
  ...props
}: ResumeTabProps & {
  readonly gaps: ResumeGaps;
  readonly isUnderWay: boolean;
}) {
  const { notes, review, isOpen, isFullSize, openHref } = props;
  return (
    <div
      className={[
        styles.sideCards,
        isOpen ? styles.laptopOnly : "",
        isFullSize ? styles.phoneOnly : "",
      ].join(" ")}
    >
      <GapsCard
        gaps={gaps}
        savedJobId={props.savedJobId}
        isRebuilding={isUnderWay}
        isOutOfDate={props.isOutOfDate}
        notesAction={
          notes === undefined
            ? undefined
            : {
                isOn: notes !== "off",
                address: shownHrefOf(props),
                phoneShowHref: withNotes(openHref),
              }
        }
      />
      {review === undefined ? null : <ReviewCard {...review} />}
    </div>
  );
}

// The resume's card, and beside a built one the Gaps and Review cards.
export function ResumeTab(props: ResumeTabProps) {
  const { gaps, newest, isOpen, isFullSize } = props;
  const isUnderWay = gaps !== undefined && isRebuilding(newest);
  return (
    <>
      {isOpen ? (
        <Text as="p" variant="hint" className={styles.back}>
          <Link as={RouteLink} variant="navigation" href={props.tabHref}>
            Back to the job
          </Link>
        </Text>
      ) : null}
      <div
        className={
          gaps === undefined
            ? undefined
            : [styles.withGaps, isFullSize ? styles.alone : ""].join(" ")
        }
      >
        <ResumeTabCard {...props} />
        {gaps === undefined ? null : (
          <SideCards {...props} gaps={gaps} isUnderWay={isUnderWay} />
        )}
      </div>
    </>
  );
}
