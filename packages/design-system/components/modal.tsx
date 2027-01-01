"use client";

import {
  type MouseEvent,
  type ReactNode,
  useId,
  useLayoutEffect,
  useRef,
} from "react";
import { Button } from "./button.tsx";
import { Text } from "./text.tsx";
import styles from "./modal.module.scss";

const FIRST_FIELD = 'input:not([type="hidden"]), select, textarea';

export type ModalProps = {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly title: string;
  // The line under the title.
  readonly line: string;
  // Drawn only while it is open.
  readonly children: ReactNode;
};

// A press on the backdrop names the dialog as its target, as one on the
// dialog's own padding does, so the place tells them apart.
function isOnBackdrop(event: MouseEvent<HTMLDialogElement>): boolean {
  const { left, right, top, bottom } =
    event.currentTarget.getBoundingClientRect();
  const { clientX: x, clientY: y } = event;
  return (
    event.target === event.currentTarget &&
    (x < left || x > right || y < top || y > bottom)
  );
}

// The dialog is shown as it is drawn, and closed as it goes.
function useShownAsModal() {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    // Hiding the page's scrollbar must not move the page.
    element?.toggleAttribute(
      "data-keeps-gutter",
      window.innerWidth > document.documentElement.clientWidth,
    );
    element?.showModal();
    element?.querySelector<HTMLElement>(FIRST_FIELD)?.focus();
    return () => {
      element?.close();
    };
  }, []);
  return dialog;
}

function CloseIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M3.5 3.5l9 9m0-9l-9 9" />
    </svg>
  );
}

function Header({
  titleId,
  title,
  onClose,
}: {
  readonly titleId: string;
  readonly title: string;
  readonly onClose: () => void;
}) {
  return (
    <>
      <Text
        as="h2"
        variant="section-heading"
        id={titleId}
        className={styles.title}
      >
        {title}
      </Text>
      <Button
        variant="icon"
        className={styles.close}
        aria-label="Close"
        onClick={onClose}
      >
        <CloseIcon />
      </Button>
    </>
  );
}

function OpenModal({
  onClose,
  title,
  line,
  children,
}: Omit<ModalProps, "isOpen">) {
  const dialog = useShownAsModal();
  const isPressedOnBackdrop = useRef(false);
  const titleId = useId();
  return (
    <dialog
      ref={dialog}
      className={styles.modal}
      aria-labelledby={titleId}
      // Every way out closes the dialog itself, which gives the focus back.
      // A close event comes late. React runs effects twice in development, and
      // the one from the first run's close finds the dialog open again.
      onClose={(event) => {
        if (!event.currentTarget.open) {
          onClose();
        }
      }}
      onMouseDown={(event) => {
        isPressedOnBackdrop.current = isOnBackdrop(event);
      }}
      onClick={(event) => {
        if (isPressedOnBackdrop.current && isOnBackdrop(event)) {
          event.currentTarget.close();
        }
      }}
    >
      <Header
        titleId={titleId}
        title={title}
        onClose={() => dialog.current?.close()}
      />
      <Text as="p" variant="small-muted" className={styles.line}>
        {line}
      </Text>
      {children}
    </dialog>
  );
}

// A pop-up over a dimmed page that nothing behind can be reached through. It is
// a dialog element, so where it is drawn must be able to hold one.
export function Modal({ isOpen, ...open }: ModalProps) {
  return isOpen ? <OpenModal {...open} /> : null;
}
