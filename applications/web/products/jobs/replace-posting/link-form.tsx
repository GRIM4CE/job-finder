"use client";

import { BusyDots } from "@job-finder/design-system/busy-dots";
import { Button } from "@job-finder/design-system/button";
import { TextField } from "@job-finder/design-system/text-field";
import { useActionState, useId } from "react";
import { LINK_TITLE } from "./link-words";
import { readLink } from "./read-link-action";
import {
  type FormPlace,
  PlaceFields,
  RefusalLine,
  useFocusOnFault,
} from "./replace-form";
import styles from "./replace-page.module.scss";

type LinkFormProps = FormPlace & {
  readonly postingId: number;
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

// The link and Read on one line, with the line about the link under it. In a
// pop-up that line keeps its height even with nothing under it.
export function LinkForm(props: LinkFormProps) {
  const { postingId, url, isReading, failedLine } = props;
  const [state, read, isSending] = useActionState(readLink, undefined);
  const lineId = useId();
  const form = useFocusOnFault(state);
  const message = isSending ? undefined : (state?.message ?? failedLine);
  const className =
    props.isInPlace === true
      ? `${styles.linkForm} ${styles.inPlace}`
      : styles.linkForm;
  return (
    <form ref={form} action={read} className={className}>
      <div className={styles.linkRow}>
        <input type="hidden" name="postingId" value={postingId} />
        <PlaceFields {...props} />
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
