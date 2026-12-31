"use client";

import { Button } from "@job-finder/design-system/button";
import { ButtonFaces } from "@job-finder/design-system/button-faces";
import { type FormEvent, useActionState, useEffect, useRef } from "react";
import cardStyles from "../posting-details/posting-card.module.scss";
import { buildResume } from "./build-resume-action";
import { PRESS_FAILED_TEXT } from "./unbuilt-resume";

// The heading of the card the button is in: a job's card has a link there.
const CARD_HEADING = "h2 a, h2[tabindex]";

type StartResumeButtonProps = {
  readonly savedJobId: number;
  readonly isBudgetIgnored: boolean;
  // Its look until a press fails.
  readonly variant: "primary" | "secondary";
  readonly children: string;
};

// A build that starts takes the button away, so a press moves the focus first
// to the card's heading, and one that fails brings it back.
function usePress() {
  const button = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLElement | null>(null);
  // A new object for each press that goes wrong.
  const [failure, press, isSending] = useActionState(
    async (_previous: object | undefined, formData: FormData) => {
      try {
        await buildResume(formData);
        return undefined;
      } catch {
        return {};
      }
    },
    undefined,
  );

  useEffect(() => {
    if (failure !== undefined && document.activeElement === heading.current) {
      button.current?.focus();
    }
  }, [failure]);

  const leaveFocusAtHeading = (event: FormEvent<HTMLFormElement>): void => {
    heading.current =
      event.currentTarget
        .closest("article")
        ?.querySelector<HTMLElement>(CARD_HEADING) ?? null;
    heading.current?.focus();
  };

  return {
    button,
    press,
    isSending,
    hasFailed: failure !== undefined,
    leaveFocusAtHeading,
  };
}

// The one button that starts a build. It keeps its width when its words change,
// so nothing beside it moves.
export function StartResumeButton({
  savedJobId,
  isBudgetIgnored,
  variant,
  children,
}: StartResumeButtonProps) {
  const { button, press, isSending, hasFailed, leaveFocusAtHeading } =
    usePress();

  return (
    <form
      action={press}
      className={cardStyles.formless}
      onSubmit={leaveFocusAtHeading}
    >
      <input type="hidden" name="savedJobId" value={savedJobId} />
      <input
        type="hidden"
        name="isBudgetIgnored"
        value={String(isBudgetIgnored)}
      />
      <Button
        ref={button}
        variant={hasFailed ? "failed" : variant}
        type="submit"
        disabled={isSending}
      >
        <ButtonFaces
          faces={[children, PRESS_FAILED_TEXT]}
          shown={hasFailed ? PRESS_FAILED_TEXT : children}
        />
      </Button>
    </form>
  );
}
