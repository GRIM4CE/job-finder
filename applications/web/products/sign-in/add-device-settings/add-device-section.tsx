"use client";

import { Button } from "@job-finder/design-system/button";
import { SectionCard } from "@job-finder/design-system/section-card";
import { Text } from "@job-finder/design-system/text";
import { useState } from "react";
import { createDeviceLink } from "./create-device-link-action";
import styles from "./add-device-section.module.scss";

const FAILURE_MESSAGE = "The link was not made. Try again.";

type CopyState = "idle" | "copied" | "failed";

const COPY_LABELS: Record<CopyState, string> = {
  idle: "Copy the link",
  copied: "Copied",
  failed: "Could not copy. Select the link instead.",
};

// The link stays on screen as text, so it can be copied by hand when the
// browser refuses.
function DeviceLink({ link }: { link: string }) {
  const [copyState, setCopyState] = useState<CopyState>("idle");

  async function copyLink(): Promise<void> {
    try {
      await navigator.clipboard.writeText(link);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  }

  return (
    <>
      <Text as="p" variant="small-body" className={styles.link}>
        {link}
      </Text>
      <Button
        variant="text"
        className={styles.copy}
        onClick={() => {
          void copyLink();
        }}
      >
        {COPY_LABELS[copyState]}
      </Button>
    </>
  );
}

// A rejected action counts as a failure, like one that answers undefined.
function useDeviceLink() {
  const [link, setLink] = useState<string | undefined>();
  const [hasFailed, setHasFailed] = useState(false);

  async function makeLink(): Promise<void> {
    setHasFailed(false);
    setLink(undefined);
    try {
      const made = await createDeviceLink();
      setLink(made);
      setHasFailed(made === undefined);
    } catch {
      setHasFailed(true);
    }
  }

  return { link, hasFailed, makeLink };
}

export function AddDeviceSection() {
  const { link, hasFailed, makeLink } = useDeviceLink();

  return (
    <SectionCard heading="Add a device">
      <Text as="p" variant="small-body" className={styles.text}>
        Make a link, then open it on the other device. It works once and expires
        in five minutes.
      </Text>
      <Button
        variant="secondary"
        className={styles.button}
        onClick={() => {
          void makeLink();
        }}
      >
        Make a link
      </Button>
      {link === undefined ? undefined : <DeviceLink link={link} />}
      <Text as="p" variant="error" className={styles.error} role="alert">
        {hasFailed ? FAILURE_MESSAGE : ""}
      </Text>
    </SectionCard>
  );
}
