"use client";

import type { JobDetails } from "@job-finder/database/job-details-queries";
import { Button, type ButtonVariant } from "@job-finder/design-system/button";
import { Modal } from "@job-finder/design-system/modal";
import { useState } from "react";
import { createPortal } from "react-dom";
import { LINK_TITLE } from "./link-words";
import { type GivenListing, ReplaceForms } from "./replace-forms";
import styles from "./replace-page.module.scss";

type AddLinkProps = {
  readonly variant: Extract<ButtonVariant, "text" | "small-text">;
  readonly job: Pick<JobDetails, "id" | "title" | "company">;
  readonly listing: GivenListing | undefined;
};

// The button at the end of an unread job's red line, and the pop-up it opens to
// give a link or type the posting without leaving the screen.
export function AddLink({ variant, job, listing }: AddLinkProps) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <Button
        variant={variant}
        hasTouchArea
        className={styles.addLink}
        onClick={(event) => {
          // Safari does not focus a pressed button, and the pop-up gives the
          // focus back to what had it.
          event.currentTarget.focus();
          setIsOpen(true);
        }}
      >
        Add link
      </Button>
      {/* The button is in a paragraph, which can hold no dialog. */}
      {isOpen
        ? createPortal(
            <Modal
              isOpen={isOpen}
              onClose={() => {
                setIsOpen(false);
              }}
              title={LINK_TITLE}
              line={`${job.title}, ${job.company}`}
            >
              <ReplaceForms job={job} listing={listing} isInPlace />
            </Modal>,
            document.body,
          )
        : null}
    </>
  );
}
