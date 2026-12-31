"use client";

import { BusyDots } from "@job-finder/design-system/busy-dots";
import { Button } from "@job-finder/design-system/button";
import { Text } from "@job-finder/design-system/text";
import {
  createContext,
  type ReactNode,
  type RefObject,
  useActionState,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { buildResume } from "./build-resume-action";
import { BuildStatusLine } from "./build-status-line";
import {
  memoryAfter,
  type NewestBuild,
  NOTHING_SEEN,
  OUT_OF_DATE_TEXT,
  readOutWordsOf,
  REBUILDING_TEXT,
  type RebuildLinkState,
  rebuildLinkStateOf,
  type RebuildMemory,
  type RebuildPress,
} from "./rebuild-link-state";
import styles from "./resume-tab.module.scss";

type Sent = Omit<RebuildPress, "hasFailed"> & { readonly formData: FormData };

type Rebuild = RebuildLinkState & {
  readonly newest: NewestBuild;
  readonly memory: RebuildMemory;
  readonly isSending: boolean;
  readonly send: (sent: Sent) => void;
};

const RebuildContext = createContext<Rebuild | undefined>(undefined);

async function pressRebuild(
  _previous: RebuildPress | undefined,
  { formData, ...sent }: Sent,
): Promise<RebuildPress> {
  try {
    await buildResume(formData);
    return { ...sent, hasFailed: false };
  } catch {
    return { ...sent, hasFailed: true };
  }
}

// Above the job's tabs, so that what the page has seen and pressed lasts while
// the tab with the link is not shown, and until the page is loaded again.
export function RebuildMemoryProvider({
  newest,
  children,
}: {
  // Undefined for a job with no build.
  readonly newest: NewestBuild | undefined;
  readonly children: ReactNode;
}) {
  const [lastPress, send, isSending] = useActionState(pressRebuild, undefined);
  const [memory, setMemory] = useState(NOTHING_SEEN);
  const kept =
    newest === undefined ? memory : memoryAfter(memory, newest, lastPress);
  if (kept !== memory) {
    setMemory(kept);
  }
  const rebuild =
    newest === undefined
      ? undefined
      : {
          ...rebuildLinkStateOf(newest, kept),
          newest,
          memory: kept,
          isSending,
          send,
        };
  return <RebuildContext value={rebuild}>{children}</RebuildContext>;
}

// Says the words to a screen reader. It is empty until they change, so that
// the link's name is not read twice before then.
function ChangedWords({ words }: { readonly words: string }) {
  const [first] = useState(words);
  const [hasChanged, setHasChanged] = useState(false);
  if (!hasChanged && words !== first) {
    setHasChanged(true);
  }
  return (
    <BuildStatusLine
      words={hasChanged ? words : ""}
      isSeen={false}
      variant="body"
      className={undefined}
    />
  );
}

// Apart from the line at the foot, so that it is still there when that line goes.
export function RebuildStatusLine({
  isOutOfDate,
}: {
  readonly isOutOfDate: boolean;
}) {
  const rebuild = useContext(RebuildContext);
  return rebuild === undefined ? null : (
    <ChangedWords
      words={readOutWordsOf(rebuild.newest, rebuild.memory, isOutOfDate)}
    />
  );
}

// A rebuild that leaves the resume current takes the line away, and a focus
// that was on its link moves to the card's heading. Development also runs the
// cleanup while the link stays, so it waits to see that the link has gone.
function useFocusKeptOnCard(link: RefObject<HTMLButtonElement | null>) {
  useLayoutEffect(() => {
    const button = link.current;
    return () => {
      if (button === null || document.activeElement !== button) {
        return;
      }
      const heading = button
        .closest("article")
        ?.querySelector<HTMLElement>("h2[tabindex]");
      queueMicrotask(() => {
        if (!button.isConnected) {
          heading?.focus();
        }
      });
    };
  }, [link]);
}

// Off by aria-disabled, so that the focus stays on it while the resume is
// rebuilt. It ends the line, so its longer words take no other thing's place.
function SubmitLink({
  words,
  isFailed,
  isPressable,
}: Pick<Rebuild, "words" | "isFailed"> & { readonly isPressable: boolean }) {
  const link = useRef<HTMLButtonElement>(null);
  useFocusKeptOnCard(link);
  return (
    <Button
      ref={link}
      variant={isFailed ? "quiet-text-failed" : "quiet-text"}
      type="submit"
      aria-disabled={!isPressable}
    >
      {words}
      {words === REBUILDING_TEXT ? <BusyDots /> : null}
    </Button>
  );
}

function PressForm({
  savedJobId,
  words,
  isFailed,
  isOff,
  isBudgetIgnored,
  newest,
  isSending,
  send,
}: Rebuild & { readonly savedJobId: number }) {
  const isPressable = !isOff && !isSending;
  return (
    <form
      action={(formData) => {
        send({ formData, rowIdBefore: newest.id, isBudgetIgnored });
      }}
      onSubmit={(event) => {
        if (!isPressable) {
          event.preventDefault();
        }
      }}
    >
      <input type="hidden" name="savedJobId" value={savedJobId} />
      <input
        type="hidden"
        name="isBudgetIgnored"
        value={String(isBudgetIgnored)}
      />
      <SubmitLink words={words} isFailed={isFailed} isPressable={isPressable} />
    </form>
  );
}

// The line at the foot of the Gaps card of a resume that is out of date.
export function RebuildLine({ savedJobId }: { readonly savedJobId: number }) {
  const rebuild = useContext(RebuildContext);
  return rebuild === undefined ? null : (
    <div className={styles.outOfDate}>
      <Text as="p" variant="hint" className={styles.words}>
        {OUT_OF_DATE_TEXT}
      </Text>
      <PressForm {...rebuild} savedJobId={savedJobId} />
    </div>
  );
}
