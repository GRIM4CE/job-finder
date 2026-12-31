"use client";

import type { JobsSort } from "@job-finder/database/posting-queries";
import type { JobsView } from "@job-finder/database/saved-job-queries";
import { BusyDots } from "@job-finder/design-system/busy-dots";
import { Button } from "@job-finder/design-system/button";
import { TextField } from "@job-finder/design-system/text-field";
import { useActionState, useId } from "react";
import { LINK_TITLE } from "./link-words";
import { readLink } from "./read-link-action";
import { ListFields, RefusalLine, useFocusOnFault } from "./replace-form";
import styles from "./replace-page.module.scss";

type LinkFormProps = {
  readonly postingId: number;
  // The list the job was opened from, its page and its sort.
  readonly openedFrom: JobsView | undefined;
  readonly page: number;
  readonly sort: JobsSort;
  // The link given last, empty when none was.
  readonly url: string;
  readonly isReading: boolean;
  // Why the link given last was not read.
  readonly failedLine: string | undefined;
};

type LinkRowProps = Pick<LinkFormProps, "url" | "isReading"> & {
  readonly isSending: boolean;
  readonly isRefused: boolean;
  // The line about the link, when there is one.
  readonly lineId: string | undefined;
};

function ReadButton({
  isReading,
  isSending,
}: Pick<LinkRowProps, "isReading" | "isSending">) {
  return (
    <Button
      variant="primary"
      type="submit"
      disabled={isSending || isReading}
      className={styles.read}
    >
      {isReading ? (
        <>
          Reading
          <BusyDots />
        </>
      ) : (
        "Read"
      )}
    </Button>
  );
}

function LinkRow({
  url,
  isReading,
  isSending,
  isRefused,
  lineId,
}: LinkRowProps) {
  return (
    <>
      <TextField
        label={LINK_TITLE}
        isLabelHidden
        isButtonHeight
        type="text"
        inputMode="url"
        name="link"
        autoComplete="off"
        className={styles.linkField}
        defaultValue={url}
        readOnly={isReading}
        aria-invalid={isRefused}
        aria-describedby={lineId}
      />
      <ReadButton isReading={isReading} isSending={isSending} />
    </>
  );
}

// The link and Read on one line, with the line about the link under it.
export function LinkForm({
  postingId,
  openedFrom,
  page,
  sort,
  url,
  isReading,
  failedLine,
}: LinkFormProps) {
  const [state, read, isSending] = useActionState(readLink, undefined);
  const lineId = useId();
  const form = useFocusOnFault(state);
  const message = isSending ? undefined : (state?.message ?? failedLine);
  return (
    <form ref={form} action={read} className={styles.linkForm}>
      <div className={styles.linkRow}>
        <input type="hidden" name="postingId" value={postingId} />
        <ListFields openedFrom={openedFrom} page={page} sort={sort} />
        <LinkRow
          url={state?.typed ?? url}
          isReading={isReading}
          isSending={isSending}
          isRefused={state !== undefined && !isSending}
          lineId={message === undefined ? undefined : lineId}
        />
      </div>
      <div className={styles.linkLine}>
        <RefusalLine id={lineId} message={message} />
      </div>
    </form>
  );
}
