"use client";

import { Button } from "@job-finder/design-system/button";
import { Chip } from "@job-finder/design-system/chip";
import { Text } from "@job-finder/design-system/text";
import { useId, useState } from "react";
import { useFormStatus } from "react-dom";
import styles from "./passkeys-section.module.scss";
import { removePasskey } from "./remove-passkey-action";

type ListedPasskey = {
  readonly id: number;
  readonly name: string;
  readonly datesText: string;
  readonly isThisDevice: boolean;
};

const ONLY_PASSKEY_QUESTION =
  "Remove the only passkey? You will be signed out, and Job Finder goes back to first-time setup.";
const THIS_DEVICE_QUESTION =
  "Remove the passkey for this device? You will be signed out here straight away, and its sessions end.";
const OTHER_DEVICE_QUESTION =
  "Remove this passkey? Any device signed in with it is signed out.";

function removalQuestion(isOnly: boolean, isThisDevice: boolean): string {
  if (isOnly) {
    return ONLY_PASSKEY_QUESTION;
  }
  return isThisDevice ? THIS_DEVICE_QUESTION : OTHER_DEVICE_QUESTION;
}

// A component of its own, because useFormStatus reads the form around it. Focus
// starts on "Keep it", and the question describes both buttons, so it is read
// out on arrival.
function Choices({
  questionId,
  onKeep,
}: {
  questionId: string;
  onKeep: () => void;
}) {
  const { pending: isRemoving } = useFormStatus();
  return (
    <div className={styles.choices}>
      <Button
        variant="danger"
        type="submit"
        aria-describedby={questionId}
        disabled={isRemoving}
      >
        Remove passkey
      </Button>
      <Button
        variant="secondary"
        autoFocus
        aria-describedby={questionId}
        disabled={isRemoving}
        onClick={onKeep}
      >
        Keep it
      </Button>
    </div>
  );
}

export function RemovePasskeyConfirmation({
  passkeyId,
  question,
  onKeep,
}: {
  passkeyId: number;
  question: string;
  onKeep: () => void;
}) {
  const questionId = useId();
  return (
    <form action={removePasskey} className={styles.confirmation}>
      <input type="hidden" name="passkeyId" value={passkeyId} />
      <Text
        as="p"
        variant="small-body"
        className={styles.question}
        id={questionId}
      >
        {question}
      </Text>
      <Choices questionId={questionId} onKeep={onKeep} />
    </form>
  );
}

function PasskeyDetails({
  passkey,
  id,
}: {
  passkey: ListedPasskey;
  id: string;
}) {
  return (
    <div className={styles.details} id={id}>
      <div className={styles.name}>
        <Text as="span" variant="item-title">
          {passkey.name}
        </Text>
        {passkey.isThisDevice ? (
          <Chip variant="muted">This device</Chip>
        ) : undefined}
      </div>
      <Text as="p" variant="hint" className={styles.dates}>
        {passkey.datesText}
      </Text>
    </div>
  );
}

// Focus returns here after "Keep it". The row's name and dates describe the
// button, since every row's button has the same name.
function RemoveButton({
  detailsId,
  isKept,
  onRemove,
}: {
  detailsId: string;
  isKept: boolean;
  onRemove: () => void;
}) {
  return (
    <Button
      variant="text"
      autoFocus={isKept}
      aria-describedby={detailsId}
      onClick={onRemove}
    >
      Remove
    </Button>
  );
}

function PasskeyEntry({
  passkey,
  isOnly,
  isConfirming,
  isKept,
  onRemove,
  onKeep,
}: {
  passkey: ListedPasskey;
  isOnly: boolean;
  isConfirming: boolean;
  isKept: boolean;
  onRemove: () => void;
  onKeep: () => void;
}) {
  const detailsId = `passkey-${String(passkey.id)}-details`;
  return (
    <li className={styles.row}>
      <div className={styles.summary}>
        <PasskeyDetails passkey={passkey} id={detailsId} />
        {isConfirming ? undefined : (
          <RemoveButton
            detailsId={detailsId}
            isKept={isKept}
            onRemove={onRemove}
          />
        )}
      </div>
      {isConfirming ? (
        <RemovePasskeyConfirmation
          passkeyId={passkey.id}
          question={removalQuestion(isOnly, passkey.isThisDevice)}
          onKeep={onKeep}
        />
      ) : undefined}
    </li>
  );
}

export function PasskeyList({
  passkeys,
}: {
  passkeys: readonly ListedPasskey[];
}) {
  const [confirmingId, setConfirmingId] = useState<number | undefined>();
  const [keptId, setKeptId] = useState<number | undefined>();
  return (
    <ul className={styles.list}>
      {passkeys.map((passkey) => (
        <PasskeyEntry
          key={passkey.id}
          passkey={passkey}
          isOnly={passkeys.length === 1}
          isConfirming={confirmingId === passkey.id}
          isKept={keptId === passkey.id}
          onRemove={() => {
            setKeptId(undefined);
            setConfirmingId(passkey.id);
          }}
          onKeep={() => {
            setKeptId(passkey.id);
            setConfirmingId(undefined);
          }}
        />
      ))}
    </ul>
  );
}
