"use client";

// The Want and Rule out lists of Roles, kept here so that the Suggested roles
// card reads them as the form stands and adds to Want.
import {
  EntryField,
  type HeldEntries,
} from "@job-finder/design-system/entry-field";
import { createContext, type ReactNode, use, useId, useState } from "react";

type RoleLists = {
  readonly rolesWanted: HeldEntries;
  readonly rolesRuledOut: HeldEntries;
  readonly wantedInputId: string;
};

const RoleListsContext = createContext<RoleLists | undefined>(undefined);

export function useRoleLists(): RoleLists {
  const lists = use(RoleListsContext);
  if (lists === undefined) {
    throw new Error("The role lists are not provided.");
  }
  return lists;
}

export function RoleListsProvider({
  savedWanted,
  savedRuledOut,
  children,
}: {
  readonly savedWanted: readonly string[];
  readonly savedRuledOut: readonly string[];
  readonly children: ReactNode;
}) {
  const rolesWanted = useState(savedWanted);
  const rolesRuledOut = useState(savedRuledOut);
  const wantedInputId = useId();
  return (
    <RoleListsContext value={{ rolesWanted, rolesRuledOut, wantedInputId }}>
      {children}
    </RoleListsContext>
  );
}

export function RoleListField({
  listKey,
  label,
  savedEntries,
}: {
  readonly listKey: "rolesWanted" | "rolesRuledOut";
  readonly label: string;
  readonly savedEntries: readonly string[];
}) {
  const lists = useRoleLists();
  return (
    <EntryField
      label={label}
      name={listKey}
      savedEntries={savedEntries}
      held={lists[listKey]}
      inputId={listKey === "rolesWanted" ? lists.wantedInputId : undefined}
    />
  );
}
