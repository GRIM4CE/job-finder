"use client";

import { Button } from "@job-finder/design-system/button";
import { createContext, useOptimistic } from "react";
import { dismissJob } from "./dismiss-job-action";
import { saveJob } from "./save-job-action";

// The `.leaving` transitions in the style file take the same time; change both.
const COLLAPSE_MILLISECONDS = 200;

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export type CardAction = (formData: FormData) => Promise<void>;

type LeavingWith = (action: CardAction) => CardAction;

// For a control in a part of the card that the server draws.
export const LeavingCardContext = createContext<LeavingWith>(
  (action) => action,
);

export function useLeavingCard(): [boolean, LeavingWith] {
  const [isLeaving, setIsLeaving] = useOptimistic(false);
  const leavingWith =
    (action: CardAction): CardAction =>
    async (formData) => {
      setIsLeaving(true);
      if (!prefersReducedMotion()) {
        await wait(COLLAPSE_MILLISECONDS);
      }
      await action(formData);
    };
  return [isLeaving, leavingWith];
}

type ActionFormProps = {
  readonly action: CardAction;
  readonly postingId: number;
  readonly variant: "primary" | "secondary";
  readonly children: string;
};

function ActionForm({ action, postingId, variant, children }: ActionFormProps) {
  return (
    <form action={action}>
      <input type="hidden" name="postingId" value={postingId} />
      <Button variant={variant} type="submit">
        {children}
      </Button>
    </form>
  );
}

export function CardActions({
  postingId,
  leavingWith,
}: {
  readonly postingId: number;
  readonly leavingWith: LeavingWith;
}) {
  return (
    <>
      <ActionForm
        action={leavingWith(dismissJob)}
        postingId={postingId}
        variant="secondary"
      >
        Dismiss
      </ActionForm>
      <ActionForm
        action={leavingWith(saveJob)}
        postingId={postingId}
        variant="primary"
      >
        Save
      </ActionForm>
    </>
  );
}
