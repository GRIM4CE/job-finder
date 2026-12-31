"use client";

import type { NewSuggestedRole } from "@job-finder/database/suggested-role-queries";
import { Button } from "@job-finder/design-system/button";
import { SectionCard } from "@job-finder/design-system/section-card";
import { Text } from "@job-finder/design-system/text";
import { isEntryListFull, withEntry } from "@job-finder/utilities/entry-list";
import {
  type MouseEvent,
  startTransition,
  useId,
  useOptimistic,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { dismissSuggestedRole } from "./dismiss-role-action";
import { retrySuggestions } from "./retry-suggestions-action";
import { type RoleCard, type RoleFacts, roleCardOf } from "./role-choices";
import { useRoleLists } from "./role-lists";
import styles from "./suggested-roles.module.scss";

type ButtonEvent = MouseEvent<HTMLButtonElement>;

// The next role's line, else the one before, else the input of Want. A full
// list has its input off, so its last × takes the focus then.
function focusAfterLeaving(
  beside: Element | null | undefined,
  wantedInputId: string,
): void {
  const line = beside?.querySelector("button");
  const input = document.getElementById(wantedInputId) as HTMLInputElement;
  const lastRemove = [
    ...(input.parentElement?.querySelectorAll("button") ?? []),
  ].at(-1);
  (line ?? (input.disabled ? lastRemove : input))?.focus();
}

function besideOf(event: ButtonEvent): Element | null | undefined {
  const item = event.currentTarget.closest("li");
  return item?.nextElementSibling ?? item?.previousElementSibling;
}

type RoleChoice = {
  readonly isListFull: boolean;
  readonly onAdd: (event: ButtonEvent) => void;
  readonly onDismiss: (event: ButtonEvent) => void;
};

// Add and Dismiss say nothing of the role, so its name describes them.
function Choices({
  lineId,
  isListFull,
  onAdd,
  onDismiss,
}: RoleChoice & { readonly lineId: string }) {
  return (
    <div className={styles.actions}>
      <Button
        variant="secondary"
        aria-describedby={lineId}
        data-keeps-typed-entry=""
        disabled={isListFull}
        onClick={onAdd}
      >
        Add
      </Button>
      <Button
        variant="text"
        aria-describedby={lineId}
        data-keeps-typed-entry=""
        onClick={onDismiss}
      >
        Dismiss
      </Button>
    </div>
  );
}

function RoleLine({
  role,
  isOpen,
  onToggle,
  ...choice
}: RoleChoice & {
  readonly role: NewSuggestedRole;
  readonly isOpen: boolean;
  readonly onToggle: () => void;
}) {
  const lineId = useId();
  const panelId = useId();
  return (
    <li className={styles.role}>
      <Button
        variant="disclosure"
        id={lineId}
        aria-expanded={isOpen}
        aria-controls={panelId}
        data-keeps-typed-entry=""
        onClick={onToggle}
      >
        {role.name}
      </Button>
      <div id={panelId} className={styles.panel} hidden={!isOpen}>
        <Text as="p" variant="small-body" className={styles.reason}>
          {role.why}
        </Text>
        <Choices lineId={lineId} {...choice} />
      </div>
    </li>
  );
}

// Drawn here because RetryLine is another product's, and draws a form, which
// cannot sit inside the page's form. The status is there before and after a
// press of Retry, so the change of its words is said.
function Status({ kind }: { readonly kind: "looking" | "failed" }) {
  const retry = () =>
    startTransition(() => retrySuggestions().catch(() => undefined));
  return (
    <div role="status">
      {kind === "looking" ? (
        <Text as="p" variant="hint" className={styles.status}>
          Looking for roles in your resume.
        </Text>
      ) : (
        <Text as="p" variant="hint-bad" className={styles.status}>
          {"Roles could not be suggested. "}
          <Button
            variant="small-text"
            data-keeps-typed-entry=""
            onClick={retry}
          >
            Retry
          </Button>
        </Text>
      )}
    </div>
  );
}

// One role is open at a time, and Add and Dismiss move the focus on.
function useRolePresses(onDismiss: (name: string) => void) {
  const {
    rolesWanted: [wanted, setWanted],
    wantedInputId,
  } = useRoleLists();
  const [openName, setOpenName] = useState<string>();

  // The role has left the list when the focus moves, so a list that the added
  // entry filled has its input off by then.
  function add(event: ButtonEvent, name: string) {
    const beside = besideOf(event);
    flushSync(() => {
      setWanted((entries) => withEntry(entries, name));
      setOpenName(undefined);
    });
    focusAfterLeaving(beside, wantedInputId);
  }

  function dismiss(event: ButtonEvent, name: string) {
    focusAfterLeaving(besideOf(event), wantedInputId);
    setOpenName(undefined);
    onDismiss(name);
  }

  function toggle(name: string) {
    setOpenName(openName === name ? undefined : name);
  }

  return {
    openName,
    isListFull: isEntryListFull(wanted),
    add,
    dismiss,
    toggle,
  };
}

function RoleList({
  roles,
  onDismiss,
}: {
  readonly roles: Extract<RoleCard, { kind: "roles" }>["roles"];
  readonly onDismiss: (name: string) => void;
}) {
  const { openName, isListFull, add, dismiss, toggle } =
    useRolePresses(onDismiss);
  return (
    <ul className={styles.roles}>
      {roles.map((role) => (
        <RoleLine
          key={role.name}
          role={role}
          isOpen={openName === role.name}
          isListFull={isListFull}
          onToggle={() => toggle(role.name)}
          onAdd={(event) => add(event, role.name)}
          onDismiss={(event) => dismiss(event, role.name)}
        />
      ))}
    </ul>
  );
}

// Inside the page's form, so none of its buttons sends it.
export function SuggestedRolesCard({
  facts,
  className,
}: {
  readonly facts: RoleFacts;
  // For the screen's layout only.
  readonly className: string;
}) {
  const { rolesWanted, rolesRuledOut } = useRoleLists();
  // A dismissed role leaves at once, and comes back if the save fails.
  const [dismissed, addDismissed] = useOptimistic(
    facts.dismissed,
    (names, name: string) => [...names, name],
  );
  const card = roleCardOf({ ...facts, dismissed }, [
    ...rolesWanted[0],
    ...rolesRuledOut[0],
  ]);

  function dismiss(name: string) {
    startTransition(async () => {
      addDismissed(name);
      await dismissSuggestedRole(name).catch(() => undefined);
    });
  }

  if (card.kind === "absent") {
    return null;
  }
  return (
    <SectionCard heading="Suggested roles" className={className}>
      {card.kind === "roles" ? (
        <RoleList roles={card.roles} onDismiss={dismiss} />
      ) : (
        <Status kind={card.kind} />
      )}
    </SectionCard>
  );
}
